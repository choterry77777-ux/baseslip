const box=document.querySelector('.buttons');
const one=document.querySelector('#round-1'), two=document.querySelector('#round-2');
function group(mode){
  const a=mode!=='last',b=mode!=='first';
  const value=(a?180:0)+(b?500:0);
  for (const el of box.querySelectorAll('button')) el.setAttribute('aria-pressed',String(el.dataset.mode===mode));
  one.classList.toggle('omit',!a);
  two.classList.toggle('omit',!b);
  document.getElementById('total').textContent=(value/100).toFixed(2);
  document.getElementById('loss').textContent=((680-value)/100).toFixed(2);
  document.getElementById('count').textContent=(a&&b?'6':'3')+' / 6';
}
box.addEventListener('click',e=>{if(e.target.matches('button[data-mode]'))group(e.target.dataset.mode)});
box.hidden=false;
