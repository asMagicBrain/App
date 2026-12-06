import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build} from '../node_modules/esbuild/lib/main.js';
import {chromium} from '../../tools/playwright.mjs';
import {testRoot} from '../../tools/development-paths.mjs';

const output=process.env.ASMB_CALENDAR_SCROLL_OUTPUT,executablePath=process.env.ASMB_BROWSER;
assert(output&&executablePath,'Set ASMB_CALENDAR_SCROLL_OUTPUT and ASMB_BROWSER.');
const relative=path.relative(testRoot,output);
assert(path.isAbsolute(output)&&path.resolve(output)===output&&relative&&!relative.startsWith('..')&&!path.isAbsolute(relative),'Evidence must stay in ASMB_TEST_ROOT.');
await fs.mkdir(path.dirname(output),{recursive:true});
assert.equal(await fs.realpath(path.dirname(output)),path.dirname(output));
await fs.mkdir(output);
const source=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const fixture=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {NativeCourseWorkspace} from './NativeCourseWorkspace';
import {TeachCourseCalendarStudy} from './TeachCalendarStudy';
const course={id:'calendar-scroll-fixture',code:'QA101',title:'Synthetic calendar',year:'2030',season:'Fall',description:'',repository:'QA101_asTeach',sections:[],readOnly:false};
const initial={terms:{[course.id]:{monday:'2030-09-02',totalWeeks:16,sessions:[
  {id:'monday',title:'Lecture',weekday:0,start:'09:00',end:'10:20',location:'',weekFrom:1,weekTo:16},
  {id:'tuesday',title:'Lecture',weekday:1,start:'09:00',end:'10:20',location:'',weekFrom:1,weekTo:16},
  {id:'thursday',title:'Lecture',weekday:3,start:'13:00',end:'14:50',location:'',weekFrom:1,weekTo:16}
]}},noClassDays:[]};
function Fixture(){const [state,setState]=useState(initial);return <NativeCourseWorkspace descriptor={{courseId:course.id,term:'2030-fall',roles:[],projects:[]}} page="calendar" visible sidebar outline={false} filesRevision={0} onSidebarClose={()=>{}} onCalendar={()=>{}} onActiveRoot={()=>{}} onSettings={()=>{}} onOutlineClose={()=>{}} onClose={()=>{}} onRefresh={async()=>{}} registerBeforeLeave={()=>{}} calendar={<fieldset className="native-teach-calendar"><TeachCourseCalendarStudy course={course} state={state} onChange={setState} nativeMode/></fieldset>}/>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
let browser,page,failure;
try{
 await build({stdin:{contents:fixture,resolveDir:source,sourcefile:'calendar-scroll-fixture.tsx',loader:'tsx'},bundle:true,outfile:path.join(output,'fixture.js'),platform:'browser',format:'iife',jsx:'automatic',loader:{'.woff2':'file','.woff':'file','.ttf':'file','.svg':'file'},define:{'process.env.NODE_ENV':'"test"'}});
 await fs.writeFile(path.join(output,'fixture.html'),'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>html,body,#root{height:100%;margin:0}.fw-window{--fw-bg:#fff;--fw-chrome:#f6f8fa;--fw-text:#1f2328;--fw-line:#d1d9e0;--fw-muted:#59636e;--fw-accent:#0969da}</style></head><body class="fw-window"><div id="root" style="display:flex"></div><script src="fixture.js"></script></body></html>');
 browser=await chromium.launchPersistentContext(path.join(output,'browser-profile'),{headless:true,executablePath,viewport:{width:1440,height:800},args:['--disable-background-networking']});
 page=await browser.newPage();page.setDefaultTimeout(10000);
 await page.route(/^https?:/,route=>route.abort());
 await page.goto(pathToFileURL(path.join(output,'fixture.html')).href);
 const pane=page.locator('.ncw-calendar-content'),rows=pane.locator('.tcal-table tbody tr');
 await pane.waitFor();assert.equal(await rows.count(),16);
 const geometry=()=>pane.evaluate(node=>({top:node.scrollTop,max:node.scrollHeight-node.clientHeight}));
 assert((await geometry()).max>800,'The semester exceeds the visible calendar pane.');
 const box=await pane.boundingBox();assert(box);
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.wheel(0,10000);
 await page.waitForFunction(()=>{const node=document.querySelector('.ncw-calendar-content');return node&&node.scrollHeight-node.clientHeight-node.scrollTop<2;});
 const last=await rows.last().boundingBox();assert(last&&last.y<box.y+box.height&&last.y+last.height>box.y,'Final week is visible after wheel down.');
 await page.screenshot({path:path.join(output,'final-week.png')});
 await page.mouse.wheel(0,-10000);
 await page.waitForFunction(()=>document.querySelector('.ncw-calendar-content')?.scrollTop<2);
 const first=await rows.first().boundingBox();assert(first&&first.y<box.y+box.height&&first.y+first.height>box.y,'First week is visible after wheel up.');
 await page.screenshot({path:path.join(output,'first-week.png')});
}catch(error){failure=error;}finally{await browser?.close().catch(()=>{});await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:!failure,error:failure?.stack??null},null,2));}
if(failure)throw failure;
console.log(JSON.stringify({passed:true,output}));
