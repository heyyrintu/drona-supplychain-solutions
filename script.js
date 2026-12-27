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

  const submitButton = enquiryForm.querySelector('button[type="submit"]');
  const status = document.querySelector('#form-status');
  submitButton.disabled = false;

  enquiryForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (submitButton.disabled || !enquiryForm.reportValidity()) {
      return;
    }

    const values = new FormData(enquiryForm);
    if (values.get('_honey')) {
      return;
    }

    submitButton.disabled = true;
    submitButton.textContent = 'Sending…';
    enquiryForm.setAttribute('aria-busy', 'true');
    status.dataset.state = 'pending';
    status.textContent = 'Sending your enquiry…';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);
    const confirmationNotice = setTimeout(() => {
      status.textContent = 'Still waiting for delivery confirmation. Please keep this page open and avoid submitting again.';
    }, 15000);

    try {
      const response = await fetch('https://formsubmit.co/ajax/info@dronasupplychainsolutions.com', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
        body: JSON.stringify({
          name: values.get('name'),
          company: values.get('company'),
          email: values.get('email'),
          phone: values.get('phone') || 'Not provided',
          service: values.get('service') ? serviceField.selectedOptions[0].textContent : 'To discuss',
          message: values.get('message'),
          _honey: '',
          _subject: 'Website enquiry — Drona Supplychain Solutions',
          _template: 'table',
          _url: 'https://www.dronasupplychainsolutions.com/contact.html'
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error('Submission rejected');
      }

      // An activation response is not proof that the enquiry was delivered.
      if (/activat|confirm.{0,25}email|verify.{0,25}email/i.test(result.message || '')) {
        status.dataset.state = 'error';
        status.textContent = 'Online enquiries are being set up. Please call +91 87774 30172. Your details are still here.';
        return;
      }

      if (result.success !== true && result.success !== 'true') {
        throw new Error('Submission was not accepted');
      }

      status.dataset.state = 'success';
      status.textContent = 'Thank you. Your enquiry has been submitted to our team.';
      enquiryForm.reset();
    } catch (error) {
      if (error.name === 'AbortError' || error.name === 'TypeError') {
        status.dataset.state = 'unconfirmed';
        status.textContent = 'Delivery confirmation is delayed. Your enquiry may already have reached us. Please call +91 87774 30172 before submitting again.';
      } else {
        status.dataset.state = 'error';
        status.textContent = 'The enquiry service did not accept your submission. Your details are still here. Please call +91 87774 30172.';
      }
    } finally {
      clearTimeout(timeout);
      clearTimeout(confirmationNotice);
      submitButton.disabled = false;
      submitButton.textContent = 'Send enquiry';
      enquiryForm.removeAttribute('aria-busy');
    }
  });
}

// Browser-local sample optimiser. The distances below are fictional, in km;
// all permutations are evaluated for a small, closed route, not a live AI system.
const planner = document.querySelector('#planner-scenario');
if (planner) {
  const samples = {
    inbound: {names:['Consolidation depot','Supplier A','Supplier B','Supplier C'], order:[3,1,2], distances:[[0,12,24,9],[12,0,11,16],[24,11,0,20],[9,16,20,0]], description:'Three supplier pickups followed by return to the consolidation depot.'},
    distribution: {names:['Dispatch hub','Dealer A','Dealer B','Dealer C'], order:[2,1,3], distances:[[0,18,37,25],[18,0,21,12],[37,21,0,15],[25,12,15,0]], description:'Deliver three dealer shipments and return to the dispatch hub.'},
    spares: {names:['Spares hub','Service A','Service B','Service C'], order:[2,3,1], distances:[[0,8,29,17],[8,0,24,10],[29,24,0,13],[17,10,13,0]], description:'Replenish three service centres and return to the spares hub.'}
  };
  const permutations = (stops) => stops.length===0 ? [[]] : stops.flatMap((stop,i)=>permutations(stops.filter((_,j)=>i!==j)).map(rest=>[stop,...rest]));
  const length = (route,matrix) => [0,...route,0].slice(1).reduce((total,next,i)=>total+matrix[[0,...route,0][i]][next],0);
  const routeText = (route,sample) => [0,...route,0].map(i=>sample.names[i]).join(' → ');
  const displaySample = (optimise=false) => {
    const sample=samples[planner.value];
    if(!sample) return;
    const original=length(sample.order,sample.distances);
    document.querySelector('#planner-description').textContent=sample.description;
    document.querySelector('#planner-original').textContent=routeText(sample.order,sample);
    document.querySelector('#planner-original-distance').textContent=`${original} sample km`;
    let best=sample.order;
    if(optimise) for(const candidate of permutations(sample.order)) if(length(candidate,sample.distances)<length(best,sample.distances)) best=candidate;
    const bestLength=length(best,sample.distances);
    document.querySelector('#planner-optimised').textContent=optimise?routeText(best,sample):'Select Optimise sample trip to calculate a sequence.';
    document.querySelector('#planner-optimised-distance').textContent=optimise?`${bestLength} sample km`:'—';
    document.querySelector('#planner-result').textContent=optimise?`${original-bestLength} sample km shorter (${Math.round(100*(original-bestLength)/original)}% reduction in this fictional scenario). Actual transport performance depends on live distances, constraints and operational conditions.`:'Compare the route lengths to see the effect of sequencing.';
  };
  planner.addEventListener('change',()=>displaySample());
  document.querySelector('#planner-run').addEventListener('click',()=>displaySample(true));
  displaySample();
}
