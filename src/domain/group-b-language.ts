export const GROUP_B_LANGUAGE_COOKIE='cb_group_b_language';
export const WEBSITE_LANGUAGES=[
 {code:'ar',name:'Arabic',native:'العربية',direction:'rtl'},
 {code:'yue-Hant',name:'Cantonese',native:'粵語',direction:'ltr'},
 {code:'en',name:'English',native:'English',direction:'ltr'},
 {code:'fr',name:'French',native:'Français',direction:'ltr'},
 {code:'de',name:'German',native:'Deutsch',direction:'ltr'},
 {code:'hi',name:'Hindi',native:'हिन्दी',direction:'ltr'},
 {code:'it',name:'Italian',native:'Italiano',direction:'ltr'},
 {code:'ja',name:'Japanese',native:'日本語',direction:'ltr'},
 {code:'kn',name:'Kannada',native:'ಕನ್ನಡ',direction:'ltr'},
 {code:'ko',name:'Korean',native:'한국어',direction:'ltr'},
 {code:'ml',name:'Malayalam',native:'മലയാളം',direction:'ltr'},
 {code:'zh-Hans',name:'Mandarin',native:'简体中文',direction:'ltr'},
 {code:'pt',name:'Portuguese',native:'Português',direction:'ltr'},
 {code:'es',name:'Spanish',native:'Español',direction:'ltr'},
 {code:'ta',name:'Tamil',native:'தமிழ்',direction:'ltr'},
 {code:'te',name:'Telugu',native:'తెలుగు',direction:'ltr'},
 {code:'ur',name:'Urdu',native:'اردو',direction:'rtl'},
] as const;
export type WebsiteLanguage=typeof WEBSITE_LANGUAGES[number]['code'];
export type LanguageDictionary=Readonly<Record<string,string>>;
export function readWebsiteLanguage(value:unknown):WebsiteLanguage{return WEBSITE_LANGUAGES.some(row=>row.code===value)?value as WebsiteLanguage:'en';}
export function websiteLanguageInfo(code:WebsiteLanguage){return WEBSITE_LANGUAGES.find(row=>row.code===code)!;}
type DictionaryIndex={exact:Map<string,string>;templates:{pattern:RegExp;tokens:string[];value:string}[]};
const dictionaryIndexes=new WeakMap<LanguageDictionary,DictionaryIndex>();
const escapePattern=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function dictionaryIndex(dictionary:LanguageDictionary):DictionaryIndex{
 const cached=dictionaryIndexes.get(dictionary);if(cached)return cached;
 const exact=new Map<string,string>(),templates:DictionaryIndex['templates']=[];
 for(const[source,value]of Object.entries(dictionary)){
  exact.set(source.toLocaleLowerCase('en'),value);
  const tokens=[...source.matchAll(/\{(\w+)\}/g)];
  if(!tokens.length)continue;
  let pattern='^',last=0;
  for(const token of tokens){pattern+=escapePattern(source.slice(last,token.index));pattern+=['count','total','days','version'].includes(token[1])?'([0-9][0-9.,]*)':'(.+?)';last=token.index!+token[0].length;}
  pattern+=escapePattern(source.slice(last))+'$';
  templates.push({pattern:new RegExp(pattern,'i'),tokens:tokens.map(row=>row[1]),value});
 }
 const index={exact,templates};dictionaryIndexes.set(dictionary,index);return index;
}
/** Translate only known application copy. Values inside a template keep their contents. */
export function languageText(text:string,dictionary:LanguageDictionary):string{
 const core=text.trim().replace(/\s+/g,' ');if(!core)return text;
 if(/^(CampusBridge|Product Alchemy)$/i.test(core))return text;
 const index=dictionaryIndex(dictionary);
 const exact=index.exact.get(core.toLocaleLowerCase('en'));
 if(exact)return text.replace(text.trim(),exact);
 // Only these application-generated suffixes are composed from independently
 // translated copy. Never split arbitrary student text into guessed sentences.
 for(const pattern of [/^(.*) (Household amount divided by \d+\.)$/, /^(.*) (Monthly share spreads a semester premium over \d+ months; billing may be upfront\.)$/]){
  const match=pattern.exec(core);if(!match)continue;
  const before=languageText(match[1],dictionary),after=languageText(match[2],dictionary);
  if(before!==match[1]||after!==match[2])return text.replace(text.trim(),`${before} ${after}`);
 }
 for(const template of index.templates){
  const match=template.pattern.exec(core);if(!match)continue;
  const values=new Map(template.tokens.map((token,i)=>{const value=match[i+1];return[token,['electricity','internet'].includes(token)?index.exact.get(value.toLocaleLowerCase('en'))??value:value];}));
  const translated=template.value.replace(/\{(\w+)\}/g,(_,token:string)=>values.get(token)??`{${token}}`);
  return text.replace(text.trim(),translated);
 }
 if(core.includes(' · ')){const parts=core.split(' · '),translated=parts.map(part=>index.exact.get(part.toLocaleLowerCase('en'))??part);if(translated.some((part,i)=>part!==parts[i]))return text.replace(text.trim(),translated.join(' · '));}
 return text;
}
