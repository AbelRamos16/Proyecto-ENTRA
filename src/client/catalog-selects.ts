const instrument = document.querySelector<HTMLSelectElement>('[data-catalog="instrument"]');
const collaboration = document.querySelector<HTMLSelectElement>('[data-catalog="collaboration"]');
if (instrument && collaboration) {
  collaboration.disabled = false;
}
