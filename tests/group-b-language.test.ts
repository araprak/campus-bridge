import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {WEBSITE_LANGUAGES,readWebsiteLanguage,websiteLanguageInfo,languageText} from '../src/domain/group-b-language.ts';
test('the exact requested languages appear once in alphabetical order with Arabic and Urdu RTL',()=>{
 const expected=['Arabic','Cantonese','English','French','German','Hindi','Italian','Japanese','Kannada','Korean','Malayalam','Mandarin','Portuguese','Spanish','Tamil','Telugu','Urdu'];
 assert.deepEqual(WEBSITE_LANGUAGES.map(row=>row.name),expected);
 assert.equal(new Set(WEBSITE_LANGUAGES.map(row=>row.code)).size,17);
 assert.deepEqual(WEBSITE_LANGUAGES.filter(row=>row.direction==='rtl').map(row=>row.code),['ar','ur']);
 for(const value of [undefined,null,'','unknown','<script>','en-US','AR',{},42])assert.equal(readWebsiteLanguage(value),'en');
 for(const row of WEBSITE_LANGUAGES){assert.equal(readWebsiteLanguage(row.code),row.code);assert.deepEqual(websiteLanguageInfo(row.code),row);}
});
test('translations preserve whitespace, case-insensitive UI headings and unknown values without changing their content',()=>{
 const dict={'My plan':'मेरा प्लान','Save':'सहेजें'};
 assert.equal(languageText('  My plan\n',dict),'  मेरा प्लान\n');
 assert.equal(languageText('MY PLAN',dict),'मेरा प्लान');
 for(const input of ['alex@example.invalid','1234.56','My personal reminder','https://example.invalid/','  '])assert.equal(languageText(input,dict),input);
 assert.equal(languageText('My plan',{}),'My plan');
 assert.equal(languageText('CampusBridge',{'CAMPUSBRIDGE':'PONT DE CAMPING'}),'CampusBridge');
 assert.equal(languageText('Product Alchemy',{'PRODUCT ALCHEMY':'Translated name'}),'Product Alchemy');
});
test('all sixteen translated catalogues cover every source phrase and preserve template tokens',async()=>{
 const source=JSON.parse(await readFile(new URL('../src/data/language-source.json',import.meta.url),'utf8')) as string[];
 assert.equal(source.length,new Set(source).size);
 for(const language of WEBSITE_LANGUAGES.filter(row=>row.code!=='en')){
  const dictionary=JSON.parse(await readFile(new URL(`../src/data/locales/${language.code}.json`,import.meta.url),'utf8')) as Record<string,string>;
  assert.deepEqual(Object.keys(dictionary).sort(),[...source].sort(),language.name);
  for(const phrase of source){assert.equal(typeof dictionary[phrase],'string',`${language.code}: ${phrase}`);assert.ok(dictionary[phrase].trim(),`${language.code}: ${phrase}`);assert.deepEqual(dictionary[phrase].match(/\{\w+\}/g)??[],phrase.match(/\{\w+\}/g)??[],`${language.code} tokens`);}
 }
});

test('dynamic application phrases retain names and values and never use inherited object properties',()=>{
 const dictionary={'Welcome, {name}.':'नमस्ते, {name}।','{count} of {total} steps complete':'{total} में से {count} चरण पूरे','Version history · v{version}':'संस्करण इतिहास · v{version}','Off campus':'कैंपस के बाहर','Shared household':'साझा घर'};
 assert.equal(languageText('Welcome, Home.',dictionary),'नमस्ते, Home।');
 assert.equal(languageText('3 of 12 steps complete',dictionary),'12 में से 3 चरण पूरे');
 assert.equal(languageText('Version history · v2.9.0',dictionary),'संस्करण इतिहास · v2.9.0');
 assert.equal(languageText('Off campus · Shared household',dictionary),'कैंपस के बाहर · साझा घर');
 for(const input of ['constructor','toString','__proto__','three of twelve steps complete'])assert.equal(languageText(input,dictionary),input);
});
test('page, student guidance and service catalogs each have complete locally bundled translations',async()=>{
 for(const module of ['pages','guidance','services']){
  const source=JSON.parse(await readFile(new URL(`../src/data/language-${module}.json`,import.meta.url),'utf8')) as string[];
  assert.equal(source.length,new Set(source).size,module);
  for(const language of WEBSITE_LANGUAGES.filter(row=>row.code!=='en')){
   const dictionary=JSON.parse(await readFile(new URL(`../src/data/locales/${module}/${language.code}.json`,import.meta.url),'utf8')) as Record<string,string>;
   assert.deepEqual(Object.keys(dictionary).sort(),[...source].sort(),`${module}: ${language.name}`);
   for(const phrase of source){assert.equal(typeof dictionary[phrase],'string');assert.ok(dictionary[phrase].trim(),`${module}/${language.code}: ${phrase}`);assert.deepEqual((dictionary[phrase].match(/\{\w+\}/g)??[]).sort(),(phrase.match(/\{\w+\}/g)??[]).sort(),`${module}/${language.code} template tokens`);}
  }
 }
});
test('About, public navigation and substantive student guidance have translations in every requested language',async()=>{
 const about=await readFile(new URL('../src/app/about/page.tsx',import.meta.url),'utf8');
 const journey=about.match(/<p className=\{styles.journey\}>([^<]+)<\/p>/)?.[1];assert.ok(journey);
 for(const language of WEBSITE_LANGUAGES.filter(row=>row.code!=='en')){
  const pages=JSON.parse(await readFile(new URL(`../src/data/locales/pages/${language.code}.json`,import.meta.url),'utf8')) as Record<string,string>;
  for(const phrase of [journey,'CampusBridge · A student project by Product Alchemy','Moving to a new country and university comes with a lot of questions at once. CampusBridge helps international UTD students prepare before arrival and get settled during their first 30 days, especially when living independently or off campus.']){assert.ok(pages[phrase],`${language.name}: missing public page copy`);assert.notEqual(pages[phrase],phrase,language.name);}
 }
});

test('known composed budget notes and preference summaries translate without changing amounts or choices',()=>{
 const dictionary={
  'Published quote.':'Devis publié.',
  'Household amount divided by {count}.':'Montant du foyer divisé par {count}.',
  'Monthly share spreads a semester premium over {count} months; billing may be upfront.':'La part mensuelle répartit la prime sur {count} mois ; le paiement peut être initial.',
  'Electricity: {electricity}. Internet: {internet}.':'Électricité : {electricity}. Internet : {internet}.',
  'provided by housing':'fourni par le logement','household arranges it':'le foyer s’en charge',
 };
 assert.equal(languageText('Published quote. Household amount divided by 2.',dictionary),'Devis publié. Montant du foyer divisé par 2.');
 assert.equal(languageText('Published quote. Monthly share spreads a semester premium over 5 months; billing may be upfront.',dictionary),'Devis publié. La part mensuelle répartit la prime sur 5 mois ; le paiement peut être initial.');
 assert.equal(languageText('Electricity: provided by housing. Internet: household arranges it.',dictionary),'Électricité : fourni par le logement. Internet : le foyer s’en charge.');
 assert.equal(languageText('My own unchanged note with 1250.00 USD',dictionary),'My own unchanged note with 1250.00 USD');
});
