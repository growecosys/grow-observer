import {guide,fields} from './method.js'
import {cooperative,pages,plans,metrics,links} from './data.js'
import {years,projects} from './catalog.js'
const sections={method:[...guide,["worksheet",...fields]],strategy:[...plans,cooperative,['goals','Entregas 2027'],['funds','Recursos']],impact:[...metrics,['finance','Allo Builders']],projects,history:years,sources:Object.entries(links),home:[...metrics,...plans]}
export const targetExists=(p,s)=>Object.hasOwn(pages,p)&&(s==='page'||sections[p].some(x=>x[0]===s))
export const reviewContext=(p,s)=>({page:pages[p],section:sections[p]?.find(x=>x[0]===s)??pages[p],sources:links,url:'#'+p+'/'+s})
