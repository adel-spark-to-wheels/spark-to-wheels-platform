import { chromium } from 'playwright';
const b=await chromium.launch();const p=await b.newPage({viewport:{width:420,height:800}});
for(const h of ['','#/lessons','#/login','#/lab']){await p.goto('https://spark-to-wheels.pages.dev/'+h);await p.waitForTimeout(2500);const t=await p.evaluate(()=>document.body.innerText);console.log(h||'home',/ADEL AUTO ACADEMY/i.test(t),/spark to wheels/i.test(t), (await p.title()));}
await b.close();
