import nodemailer from 'nodemailer';

export type ProposalEmail={to:string;title:string;from:string;message:string};
export interface ProposalNotifier{send(input:ProposalEmail):Promise<void>}

const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));

export class ResendProposalNotifier implements ProposalNotifier{
 async send(input:ProposalEmail):Promise<void>{
  const apiKey=process.env.RESEND_API_KEY?.trim(),sender=process.env.NOTIFICATION_FROM_EMAIL?.trim();
  if(!apiKey||!sender)throw new Error('Configura RESEND_API_KEY y NOTIFICATION_FROM_EMAIL para activar avisos por correo.');
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
   body:JSON.stringify({from:sender,to:[input.to],subject:'Nueva propuesta para '+input.title,html:'<div style="font-family:Arial,sans-serif;line-height:1.6;color:#14121E"><h1>ENTRA · nueva propuesta</h1><p><strong>'+escape(input.from)+'</strong> te propuso colaborar en <strong>'+escape(input.title)+'</strong>.</p><blockquote>'+escape(input.message)+'</blockquote><p>Entra a tu cuenta para escuchar la muestra y responder.</p></div>'})
  });
  if(!response.ok)throw new Error('El proveedor de correo rechazó la notificación.');
 }
}

/** Sends notification messages through the owner’s Gmail account using an app password. */
export class GmailProposalNotifier implements ProposalNotifier{
 async send(input:ProposalEmail):Promise<void>{
  const account=process.env.GMAIL_USER?.trim();
  const appPassword=process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,'');
  if(!account||!appPassword)throw new Error('Configura GMAIL_USER y GMAIL_APP_PASSWORD para activar avisos por Gmail.');
  const transporter=nodemailer.createTransport({
   service:'gmail',
   auth:{user:account,pass:appPassword},
  });
  await transporter.sendMail({
   from:'ENTRA <'+account+'>',
   to:input.to,
   subject:'Nueva propuesta para '+input.title.replace(/[\r\n]/g,' '),
   text:input.from+' te propuso colaborar en '+input.title+'.\n\n'+input.message+'\n\nEntra a ENTRA para escuchar la muestra y responder.',
   html:'<div style="font-family:Arial,sans-serif;line-height:1.6;color:#14121E"><h1>ENTRA · nueva propuesta</h1><p><strong>'+escape(input.from)+'</strong> te propuso colaborar en <strong>'+escape(input.title)+'</strong>.</p><blockquote>'+escape(input.message)+'</blockquote><p>Entra a tu cuenta para escuchar la muestra y responder.</p></div>',
  });
 }
}

class EnvironmentProposalNotifier implements ProposalNotifier{
 private readonly resend=new ResendProposalNotifier();
 private readonly gmail=new GmailProposalNotifier();
 async send(input:ProposalEmail):Promise<void>{
  const gmailUser=process.env.GMAIL_USER?.trim();
  const gmailPassword=process.env.GMAIL_APP_PASSWORD?.trim();
  if(gmailUser&&gmailPassword){await this.gmail.send(input);return;}
  await this.resend.send(input);
 }
}

export const proposalNotifier:ProposalNotifier=new EnvironmentProposalNotifier();
