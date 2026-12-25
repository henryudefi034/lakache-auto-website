// Browser acceptance with synthetic fixtures only. All network requests intercepted.
// This tests the actual customer HTML/CSS/JS and layout, not hosted API behavior.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');
const site = 'https://crm-preview.example.test';
const api = 'https://syntheticcrmtest.supabase.co';
const token = 'a'.repeat(64);
const candidates = [
  {id:'a', vehicle:'Synthetic 2024 Highlander LE', source:'IAA', purchase_method:'Auction', mileage:23456,mileage_unit:'mi', fuel_type:'Gasoline', assessment:'Pending inspection', title_status:'Reported salvage',vin:'TESTVIN0000000001',condition_summary:'Reported exterior damage; inspection pending.',currency:'USD',acquisition_estimate:14000,service_fee:1000,shipping_estimate:2500, photos:[],private_note:'PRIVATE_SENTINEL'},
  {id:'b',vehicle:'Synthetic 2025 Highlander XLE',source:'Dealership',purchase_method:'Direct purchase',mileage:4810,mileage_unit:'mi',title_status:'Reported clean',condition_summary:'Inspection pending.',currency:'USD',acquisition_estimate:33000,service_fee:1000,shipping_estimate:null,photos:[]}
];
async function main(){
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [375, 768, 1440]){
      const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
      const page=await context.newPage();
      const errors=[], unexpected=[], responses=[];
      let mode='active';
      page.on('pageerror',e=>errors.push(e.message));
      await context.route('**/*',async route=>{
        const req=route.request(),u=new URL(req.url());
        if(u.origin===site){
          const files={'/vehicle-recommendations.html':'text/html','/vehicle-recommendations.css':'text/css','/vehicle-recommendations.js':'application/javascript'};
          if(u.pathname==='/crm-config.js') return route.fulfill({contentType:'application/javascript',body:'window.LAKACHE_CRM_CONFIG='+JSON.stringify({acquisitionEnabled:true,acquisitionOrigin:site,acquisitionProjectUrl:api,url:api,publishableKey:'sb_publishable_synthetic_only'})+';'});
          if(files[u.pathname])return route.fulfill({contentType:files[u.pathname],body:readFileSync(u.pathname.slice(1),'utf8')});
        }
        if(u.origin===api){
          const headers={'access-control-allow-origin':site,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'apikey,content-type','cache-control':'no-store'};
          if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
          assert.equal(req.method(),'POST');assert.equal(req.headers().referer,undefined);assert.equal(u.search,'');assert.ok(!req.url().includes(token));
          const body=req.postDataJSON();
          assert.equal(body.p_token,token);
          if(u.pathname==='/functions/v1/crm-recommendations'&&body.p_action==='review')return route.fulfill({headers,json:mode==='active'?{expires_at:'2027-01-01T00:00:00Z',candidates}:null});
          if(u.pathname==='/functions/v1/crm-recommendations'&&body.p_action==='respond'){
            responses.push(body);return route.fulfill({headers,json:mode==='active'});
          }
        }
        unexpected.push(u.origin+u.pathname);return route.abort();
      });
      await page.goto(site+'/vehicle-recommendations.html#'+token);
      await page.locator('.vehicle').nth(1).waitFor();
      assert.equal(await page.locator('.vehicle').count(),2);
      assert.equal(new URL(page.url()).hash,'');
      assert.ok(!(await page.locator('body').innerText()).includes('PRIVATE_SENTINEL'));
      const bodyText=await page.locator('body').innerText();
      assert.ok(bodyText.includes('$17,500.00'));assert.ok(bodyText.includes('Not estimated'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width);
      const cards=page.locator('.vehicle');
      const b0=await cards.nth(0).boundingBox(),b1=await cards.nth(1).boundingBox();
      if(width===375)assert.ok(b1.y>b0.y,'mobile cards stack');
      if(width===1440)assert.ok(Math.abs(b0.y-b1.y)<2,'desktop cards compare side by side');
      assert.equal(await cards.first().locator('select').inputValue(),'');
      await cards.first().locator('button').click();
      assert.equal(responses.length,0,'blank choice cannot submit');
      await cards.first().locator('select').selectOption('interested');
      await cards.first().locator('textarea').fill('Synthetic feedback');
      await cards.first().locator('button').click();
      await cards.first().getByText('Feedback recorded. No purchase commitment has been made.').waitFor();
      assert.equal(responses.length,1);assert.equal(responses[0].p_candidate,'a');assert.equal(responses[0].p_response,'interested');
      mode='revoked';
      await cards.nth(1).locator('select').selectOption('declined');
      await cards.nth(1).locator('button').click();
      await cards.nth(1).getByText('Feedback could not be recorded. Contact your Lakache Auto representative.').waitFor();
      await page.goto('about:blank');
      await page.goto(site+'/vehicle-recommendations.html#'+token);
      await page.getByText('This recommendation link is unavailable or has expired. Request a fresh link from Lakache Auto.').waitFor();
      assert.equal(await page.locator('.vehicle').count(),0);
      await page.goto('about:blank');
      await page.goto(site+'/vehicle-recommendations.html#invalid');
      await page.getByText('This recommendation link is unavailable. Request a fresh link from Lakache Auto.',{exact:true}).waitFor();
      assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
      await context.close();
    }
    await require('./crm-acquisition-customer-quote-browser.cjs')(browser);
    console.log('PASS: actual customer page in Chromium at 375, 768, 1440px; synthetic network only, feedback and fail-closed state.');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
