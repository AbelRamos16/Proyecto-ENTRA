
BEGIN;

-- =====================================================
-- 1. ROLES DE USUARIO
-- Permitir user, admin y superadmin.
-- Eliminar la restricción antigua que solo permitía
-- user y superadmin.
-- =====================================================

ALTER TABLE public.profiles
DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
DROP CONSTRAINT IF EXISTS entra_profile_role_valid;

ALTER TABLE public.profiles
ADD CONSTRAINT entra_profile_role_valid
CHECK (role IN ('user', 'admin', 'superadmin'));


-- =====================================================
-- 2. ESTADO DE BÚSQUEDA DE COLABORADORES
-- =====================================================

ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS collaboration_status
TEXT NOT NULL DEFAULT 'searching';

ALTER TABLE public.projects
DROP CONSTRAINT IF EXISTS entra_project_collaboration_status_valid;

ALTER TABLE public.projects
ADD CONSTRAINT entra_project_collaboration_status_valid
CHECK (collaboration_status IN ('searching', 'open', 'closed'));

-- Normalizar posibles valores nulos.
UPDATE public.projects
SET collaboration_status = 'searching'
WHERE collaboration_status IS NULL;


-- =====================================================
-- 3. ESTADOS DE LAS PROPUESTAS
-- Agregar withdrawn a los estados permitidos.
-- =====================================================

ALTER TABLE public.entra_proposals
DROP CONSTRAINT IF EXISTS entra_proposals_status_check;

ALTER TABLE public.entra_proposals
DROP CONSTRAINT IF EXISTS entra_proposals_status_valid;

ALTER TABLE public.entra_proposals
ADD CONSTRAINT entra_proposals_status_valid
CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn'));


-- =====================================================
-- 4. RESULTADOS DE LAS COLABORACIONES
-- =====================================================

ALTER TABLE public.entra_collaborations
ADD COLUMN IF NOT EXISTS result_note TEXT NOT NULL DEFAULT '',
ADD COLUMN IF NOT EXISTS share_result BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;


-- =====================================================
-- 5. CHAT PRIVADO DE COLABORACIONES
-- =====================================================

CREATE TABLE IF NOT EXISTS public.entra_collaboration_messages (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    collaboration_id BIGINT NOT NULL
        REFERENCES public.entra_collaborations(id)
        ON DELETE CASCADE,

    sender_id UUID NOT NULL
        REFERENCES public.profiles(id)
        ON DELETE CASCADE,

    message TEXT NOT NULL
        CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice para consultar mensajes de una colaboración
-- en orden cronológico.
CREATE INDEX IF NOT EXISTS idx_entra_collaboration_messages
ON public.entra_collaboration_messages(collaboration_id, created_at);

-- Seguridad: solo el backend puede acceder directamente.
ALTER TABLE public.entra_collaboration_messages
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.entra_collaboration_messages
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.entra_collaboration_messages
TO service_role;

GRANT USAGE, SELECT
ON SEQUENCE public.entra_collaboration_messages_id_seq
TO service_role;


-- =====================================================
-- 6. ABRIR PROYECTO CUANDO SE ACEPTA UNA PROPUESTA
-- =====================================================

CREATE OR REPLACE FUNCTION public.entra_accept_open_project()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.status = 'accepted'
       AND OLD.status = 'pending' THEN

        UPDATE public.projects
        SET collaboration_status = 'open'
        WHERE id = NEW.project_id
          AND collaboration_status = 'searching';

    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS entra_accept_open_project
ON public.entra_proposals;

CREATE TRIGGER entra_accept_open_project
AFTER UPDATE OF status
ON public.entra_proposals
FOR EACH ROW
EXECUTE FUNCTION public.entra_accept_open_project();

REVOKE ALL ON FUNCTION public.entra_accept_open_project()
FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 7. REGISTRAR RESULTADOS Y CIERRE DE COLABORACIONES
-- =====================================================

CREATE OR REPLACE FUNCTION public.entra_collaboration_result()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN

    -- Registrar fecha de cierre al completar o cancelar.
    IF NEW.status IN ('completed', 'cancelled')
       AND OLD.status = 'active' THEN

        NEW.closed_at = NOW();

    END IF;

    -- Exigir una descripción del resultado.
    IF NEW.status = 'completed'
       AND OLD.status = 'active'
       AND char_length(btrim(COALESCE(NEW.result_note, ''))) < 10 THEN

        RAISE EXCEPTION
            'Registra qué ocurrió en al menos 10 caracteres.'
            USING ERRCODE = '22023';

    END IF;

    -- Si se completa, cerrar la búsqueda del proyecto.
    IF NEW.status = 'completed'
       AND OLD.status = 'active' THEN

        UPDATE public.projects
        SET collaboration_status = 'closed',
            status = 'Finalizado'
        WHERE id = NEW.project_id;

    END IF;

    -- Si se cancela, permitir buscar otro colaborador
    -- siempre que no existan otras colaboraciones activas.
    IF NEW.status = 'cancelled'
       AND OLD.status = 'active' THEN

        IF NOT EXISTS (
            SELECT 1
            FROM public.entra_collaborations c
            WHERE c.project_id = NEW.project_id
              AND c.id <> NEW.id
              AND c.status = 'active'
        ) THEN

            UPDATE public.projects
            SET collaboration_status = 'searching'
            WHERE id = NEW.project_id
              AND status <> 'Finalizado';

        END IF;

    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS entra_collaboration_result
ON public.entra_collaborations;

CREATE TRIGGER entra_collaboration_result
BEFORE UPDATE OF status, result_note
ON public.entra_collaborations
FOR EACH ROW
EXECUTE FUNCTION public.entra_collaboration_result();

REVOKE ALL ON FUNCTION public.entra_collaboration_result()
FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 8. MODERACIÓN DE PROYECTOS
-- Solo puede ejecutarla service_role.
-- El backend debe verificar la sesión y el rol real
-- del administrador antes de invocarla.
-- =====================================================

CREATE OR REPLACE FUNCTION public.entra_moderate_project(
    p_actor UUID,
    p_project BIGINT,
    p_hidden BOOLEAN,
    p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    project_owner UUID;
    project_title TEXT;
BEGIN

    -- Verificar que el actor sea administrador.
    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = p_actor
          AND role IN ('admin', 'superadmin')
    ) THEN

        RAISE EXCEPTION 'Acceso exclusivo del administrador.'
            USING ERRCODE = '42501';

    END IF;

    -- Validar el motivo de moderación.
    IF char_length(btrim(COALESCE(p_reason, '')))
       NOT BETWEEN 10 AND 500 THEN

        RAISE EXCEPTION
            'Indica un motivo de 10 a 500 caracteres.'
            USING ERRCODE = '22023';

    END IF;

    -- Actualizar el proyecto.
    UPDATE public.projects
    SET moderation_hidden = p_hidden,
        moderation_reason = btrim(p_reason)
    WHERE id = p_project
    RETURNING owner_id, title
    INTO project_owner, project_title;

    IF NOT FOUND THEN

        RAISE EXCEPTION 'Proyecto no encontrado.'
            USING ERRCODE = 'P0002';

    END IF;

    -- Resolver reportes abiertos del proyecto.
    UPDATE public.entra_reports
    SET status = 'resolved',
        resolved_by = p_actor,
        resolved_at = NOW()
    WHERE project_id = p_project
      AND status = 'open';

    -- Notificar al propietario.
    INSERT INTO public.entra_notifications (
        user_id,
        kind,
        message,
        project_id
    )
    VALUES (
        project_owner,
        'moderation',
        'Tu publicación «' || project_title || '» fue ' ||
        CASE
            WHEN p_hidden THEN 'ocultada: '
            ELSE 'restaurada: '
        END || btrim(p_reason),
        p_project
    );

END;
$$;

-- Impedir que usuarios normales invoquen la función.
REVOKE ALL ON FUNCTION public.entra_moderate_project(
    UUID, BIGINT, BOOLEAN, TEXT
)
FROM PUBLIC, anon, authenticated;

-- Permitir que el backend la invoque mediante service_role.
GRANT EXECUTE ON FUNCTION public.entra_moderate_project(
    UUID, BIGINT, BOOLEAN, TEXT
)
TO service_role;


-- =====================================================
-- 9. FINALIZAR MIGRACIÓN
-- =====================================================

COMMIT;
