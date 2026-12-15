const menu = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('open', open);
}

menu.addEventListener('click', () => {
  setMenu(menu.getAttribute('aria-expanded') === 'false');
});

navigation.addEventListener('click', (event) => {
  const link = event.target.closest('a');

  if (link && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    const target = link.hash ? document.querySelector(link.hash) : null;
    if (target) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

matchMedia('(min-width: 901px)').addEventListener('change', () => setMenu(false));

document.querySelector('#year').textContent = new Date().getFullYear();
document.documentElement.classList.add('js');

const enquiryForm = document.querySelector('#enquiry-form');

if (enquiryForm) {
  const requestedService = new URLSearchParams(window.location.search).get('service');
  const serviceField = enquiryForm.elements.namedItem('service');

  if (requestedService && Array.from(serviceField.options).some(option => option.value === requestedService)) {
    serviceField.value = requestedService;
  }

  enquiryForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!enquiryForm.reportValidity()) {
      return;
    }

    const values = new FormData(enquiryForm);
    const serviceName = serviceField.selectedOptions[0].textContent;
    const subject = 'Logistics enquiry from ' + values.get('company');
    const body = [
      'Name: ' + values.get('name'),
      'Company: ' + values.get('company'),
      'Email: ' + values.get('email'),
      'Phone: ' + (values.get('phone') || 'Not provided'),
      'Service: ' + (values.get('service') ? serviceName : 'To discuss'),
      '',
      'Requirements:',
      values.get('message')
    ].join('\n');

    window.location.href = 'mailto:info@dronasupplychainsolutions.com?subject='
      + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);

    document.querySelector('#form-status').textContent =
      'Your email app has been requested. Review and send the enquiry there. You can also email info@dronasupplychainsolutions.com directly.';
  });
}
