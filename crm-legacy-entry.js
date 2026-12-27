/* Legacy CRM entry: preserve recovery and unknown auth callback parameters. */
(() => {
  if (location.origin !== 'https://lakacheautos.com' || location.pathname !== '/crm.html') return;
  if (location.hash) return;
  const parameters = new URLSearchParams(location.search);
  if ([...parameters.keys()].some(key => !/^utm_(source|medium|campaign|term|content)$/i.test(key))) return;
  location.replace('https://crm.lakacheautos.com/');
})();
