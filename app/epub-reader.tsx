"use client";
import {useEffect,useRef,useState} from "react";
import type EpubBook from "epubjs/types/book";
import type Rendition from "epubjs/types/rendition";
import type Section from "epubjs/types/section";
import type {Location} from "epubjs/types/rendition";
import type {BookEntry,SearchHit,SearchRunner,TocEntry} from "@/lib/catalog";
import {readerThemes,searchText,swipeDirection,type ReaderTheme,type SwipePoint} from "@/lib/reader-tools.mjs";
import {DEFAULT_READER_SETTINGS,READER_FONT_STACKS,READER_LINE_HEIGHTS,READER_MARGINS,type ReaderFont,type ReaderSettings} from "@/lib/reader-settings.mjs";
import type {Highlight} from "@/lib/highlights.mjs";
import {HIGHLIGHT_FILLS} from "./highlight-bar";
import {moveRuler} from "./reading-ruler";
import {useT} from "./i18n";
import {msg} from "@/lib/i18n.mjs";
export type EpubControls={next:()=>Promise<void>;previous:()=>Promise<void>;go:(target:string)=>Promise<void>;goToFraction:(fraction:number)=>Promise<void>;search:SearchRunner;clearSelection:()=>void};
type Props={book:BookEntry;initialLocation?:string;zoom:number;onReady:(toc:TocEntry[],controls:EpubControls)=>void;onLocation:(label:string,atStart:boolean,atEnd:boolean,cfi:string,percent:number)=>void;onText:(text:string)=>void;onBusy:(busy:boolean)=>void;onError:(message:string)=>void;onNotice?:(message:string)=>void;onActivity:()=>void;onSwipe?:(direction:number)=>void;theme?:ReaderTheme;settings?:ReaderSettings;highlights?:Highlight[];onSelect?:(selection:{cfi:string;text:string})=>void;onHighlight?:(id:string)=>void};
const MAX_SEARCH_HITS=200;
// Inline important overrides beat the default theme and carry over to sections rendered later.
function applyTheme(r:Rendition,theme:ReaderTheme){const colors=readerThemes[theme];r.themes.override("color",colors.text,true);r.themes.override("background",colors.page,true);}
type Frame={document:Document;window:Window};

// Book pages are sandboxed frames that only accept fonts as data, so the two reading fonts are fetched once and inlined.
const fontFiles:Partial<Record<ReaderFont,[string,string]>>={hyperlegible:["Atkinson Hyperlegible","atkinson-hyperlegible-latin"],dyslexic:["OpenDyslexic","opendyslexic-latin"]};
const fontCss=new Map<ReaderFont,Promise<string>>();
function fontFaces(font:ReaderFont){
 const file=fontFiles[font];if(!file)return Promise.resolve("");
 let css=fontCss.get(font);
 if(!css){
  css=Promise.all([400,700].map(async weight=>{
   const blob=await (await fetch(`/fonts/${file[1]}-${weight}-normal.woff2`)).blob();
   const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
   return `@font-face{font-family:"${file[0]}";font-weight:${weight};font-style:normal;font-display:swap;src:url(${data}) format("woff2")}`;
  })).then(parts=>parts.join(""));
  css.catch(()=>fontCss.delete(font));fontCss.set(font,css);
 }
 return css;
}
function applyToFrame(frame:Frame,settings:ReaderSettings){
 // epub.js sets the side padding (its column gap) inline and rewrites the top and bottom on every layout, so these go in a style sheet.
 const doc=frame.document;
 if(doc?.head){let layout=doc.getElementById("toyota-reader-layout");if(!layout){layout=doc.createElement("style");layout.id="toyota-reader-layout";doc.head.appendChild(layout);}const space=READER_MARGINS[settings.margins].page;layout.textContent="body{padding-top:"+space+" !important;padding-bottom:"+space+" !important}";}
 void fontFaces(settings.font).then(css=>{
  const doc=frame.document;if(!doc?.head)return;
  let style=doc.getElementById("toyota-reader-fonts");
  if(!css){style?.remove();return;}
  if(!style){style=doc.createElement("style");style.id="toyota-reader-fonts";doc.head.appendChild(style);}
  if(style.textContent!==css)style.textContent=css;
 }).catch(()=>{});
}
/** Font, spacing, margins and justification go on every page, including ones rendered later. */
function applySettings(r:Rendition,settings:ReaderSettings){
 const stack=READER_FONT_STACKS[settings.font];
 r.themes.override("font-family",stack||"Georgia, serif",true);
 r.themes.override("line-height",String(READER_LINE_HEIGHTS[settings.spacing]),true);
 r.themes.override("text-align",settings.justify?"justify":"start",true);
 r.themes.override("hyphens",settings.justify?"auto":"manual",true);
 r.spread(settings.spread?"auto":"none");
 for(const frame of r.getContents() as unknown as Frame[])applyToFrame(frame,settings);
}

function sectionSearch(epub:EpubBook):SearchRunner{
 return async(query,signal,onProgress)=>{
  const sections:Section[]=[];epub.spine.each((section:Section)=>sections.push(section));
  const hits:SearchHit[]=[];let matches=0;
  for(const [index,section] of sections.entries()){
   if(signal.aborted)return;
   // Leave sections the reader already holds in memory loaded.
   const wasLoaded=!!section.contents;
   await (section.load(epub.load.bind(epub)) as unknown as Promise<Element>);
   try{
    if(signal.aborted)return;
    const doc=section.document,root=doc?.body||doc?.documentElement;if(!root)continue;
    const label=(epub.navigation?.get(section.href)?.label||"").trim()||"Section "+(index+1);
    const walker=doc.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    for(let node=walker.nextNode();node;node=walker.nextNode()){
     const found=searchText(node.textContent||"",query,{limit:Math.max(0,MAX_SEARCH_HITS-hits.length)});
     matches+=found.total;
     for(const match of found.matches){
      try{const range=doc.createRange();range.setStart(node,match.start);range.setEnd(node,match.end);
       hits.push({key:section.index+":"+hits.length,target:section.cfiFromRange(range),label,count:1,before:match.before,match:match.match,after:match.after});}catch{}
     }
    }
   }finally{if(!wasLoaded)section.unload();}
   onProgress([...hits],index+1,sections.length,matches);
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 };
}

export default function EpubReader({book,initialLocation,zoom,onReady,onLocation,onText,onBusy,onError,onNotice,onActivity,onSwipe,theme="light",settings=DEFAULT_READER_SETTINGS,highlights=[],onSelect,onHighlight}:Props){
 const container=useRef<HTMLDivElement>(null),rendition=useRef<Rendition|null>(null),zoomRef=useRef(zoom),themeRef=useRef(theme),swipe=useRef(onSwipe);
 const {t}=useT(),translate=useRef(t);
 const settingsRef=useRef(settings),ruler=useRef<HTMLDivElement>(null),select=useRef(onSelect),highlightClick=useRef(onHighlight),drawn=useRef(new Map<string,string>()),[shown,setShown]=useState(0);
 useEffect(()=>{swipe.current=onSwipe;select.current=onSelect;highlightClick.current=onHighlight;translate.current=t;},[onSwipe,onSelect,onHighlight,t]);
 useEffect(()=>{let dead=false,relocationGeneration=0;let epub:EpubBook|undefined;let resizeTimer:ReturnType<typeof setTimeout>|undefined;
  // epub.js repaginates on window resizes only; banners and toolbars can also change the frame.
  const resizer=new ResizeObserver(()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!dead)(rendition.current as unknown as {resize:()=>void}|null)?.resize();},150);});
  onBusy(true);
  (async()=>{try{
   const {default:ePub}=await import("epubjs");if(dead)return;epub=ePub();await epub.open(await book.file!.arrayBuffer(),"binary");await epub.ready;if(dead)return;
   // Strip active and remote content before sections are serialized into sandboxed frames.
   epub.spine.hooks.content.register((doc:Document)=>{
    doc.querySelectorAll("script,iframe,object,embed,form,link,style,meta,audio,video").forEach(n=>n.remove());
    doc.querySelectorAll("*").forEach(el=>{for(const attr of [...el.attributes]){if(/^on/i.test(attr.name)||["style","srcset"].includes(attr.name)||((attr.name==="href"||attr.name==="src"||attr.name==="xlink:href")&&/^(https?:|\/\/|javascript:)/i.test(attr.value.trim())))el.removeAttribute(attr.name);}});
    const policy=doc.createElement("meta");policy.setAttribute("http-equiv","Content-Security-Policy");policy.setAttribute("content","default-src 'none'; img-src blob: data:; style-src 'unsafe-inline' blob: data:; font-src blob: data:; base-uri 'none'; form-action 'none'");doc.head.insertBefore(policy,doc.head.firstChild);
   });
   drawn.current.clear();
   const r=epub.renderTo(container.current!,{width:"100%",height:"100%",flow:"paginated",spread:settingsRef.current.spread?"auto":"none",allowScriptedContent:false});rendition.current=r;
   r.themes.default({body:{"font-family":"Georgia, serif","line-height":"1.8","padding":"28px !important",color:"#283341","background":"#fff"},img:{"max-width":"100%"}});
   r.themes.fontSize(String(20*zoomRef.current)+"px");applyTheme(r,themeRef.current);applySettings(r,settingsRef.current);
   // Selecting text offers the highlight toolbar.
   r.on("selected",(cfiRange:string)=>{try{const text=r.getRange(cfiRange)?.toString().replace(/\s+/g," ").trim()||"";if(text)select.current?.({cfi:cfiRange,text:text.slice(0,1000)});}catch{}});
   const nav=await epub.loaded.navigation;if(dead)return;const toc:TocEntry[]=[];
   const walk=(items:typeof nav.toc,depth=0)=>items.forEach(item=>{toc.push({title:item.label,target:item.href,depth});if(item.subitems?.length)walk(item.subitems,depth+1);});walk(nav.toc);
   // Prepare percentages before displaying any location; no late generation result can replace a newer position.
   await epub.locations.generate(1600);if(dead)return;
   r.on("relocated",async(location:Location)=>{
    if(dead)return;const generation=++relocationGeneration;onBusy(true);let pageText="";
    const isCurrent=()=>!dead&&generation===relocationGeneration;
    try{
     const range=await epub!.getRange(location.start.cfi);if(!isCurrent())return;
     const end=await epub!.getRange(location.end.cfi);if(!isCurrent())return;
     if(range.startContainer.ownerDocument===end.endContainer.ownerDocument){range.setEnd(end.endContainer,end.endOffset);pageText=range.toString();}
     else{const contents=r.getContents() as unknown as Array<{document:Document}>;pageText=contents[0]?.document.body.textContent||"";}
    }catch{if(!isCurrent())return;const contents=r.getContents() as unknown as Array<{document:Document}>;pageText=contents[0]?.document.body.textContent||"";}
    if(!isCurrent())return;
    const percent=location.atEnd?100:Math.min(99.9,Math.max(0,epub!.locations.percentageFromCfi(location.start.cfi)*100));
    onText(pageText);
    onLocation(translate.current(msg("Section {section} · page {page} of {total}"),{section:location.start.index+1,page:location.start.displayed.page,total:location.start.displayed.total}),location.atStart,location.atEnd,location.start.cfi,Number.isFinite(percent)?percent:0);
    onBusy(false);onActivity();
   });
   r.hooks.content.register((contents:{document:Document;window:Window})=>{
    const doc=contents.document;let start:SwipePoint|null=null;applyToFrame(contents,settingsRef.current);
    // The ruler lives in this page, not in the book's frame (a band there would widen the frame it is measured in).
    doc.addEventListener("pointermove",event=>{const frame=doc.defaultView?.frameElement;if(frame&&ruler.current)moveRuler(ruler.current,container.current,event.clientY+frame.getBoundingClientRect().top);});
    doc.addEventListener("pointerdown",onActivity);doc.addEventListener("keydown",onActivity);
    // Touches inside the book frame do not reach the reader, so page swipes are detected here.
    doc.addEventListener("touchstart",event=>{const touch=event.touches[0];start=event.touches.length===1&&touch?{x:touch.clientX,y:touch.clientY,time:Date.now()}:null;},{passive:true});
    doc.addEventListener("touchend",event=>{const touch=event.changedTouches[0],from=start;start=null;if(!touch||contents.window.getSelection()?.isCollapsed===false)return;
     const direction=swipeDirection(from,{x:touch.clientX,y:touch.clientY,time:Date.now()});if(direction)swipe.current?.(direction);},{passive:true});
   });
   try{await r.display(initialLocation||undefined);}catch(error){
    if(dead)return;if(!initialLocation)throw error;
    relocationGeneration++;await r.display();if(dead)return;
    onNotice?.("Your saved position could not be opened. This book has been opened at the beginning.");
   }
   if(dead)return;resizer.observe(container.current!);setShown(count=>count+1);
   onReady(toc,{next:()=>r.next(),previous:()=>r.prev(),go:target=>r.display(target),goToFraction:fraction=>r.display(epub!.locations.cfiFromPercentage(Math.min(1,Math.max(0,fraction)))),search:sectionSearch(epub),clearSelection:()=>{for(const frame of r.getContents() as unknown as Frame[])frame.window?.getSelection()?.removeAllRanges();}});
  }catch{if(!dead){onError("This EPUB could not be opened. Use an unencrypted EPUB or a PDF.");onBusy(false);}}})();
  return()=>{dead=true;relocationGeneration++;clearTimeout(resizeTimer);resizer.disconnect();rendition.current?.destroy();rendition.current=null;epub?.destroy();};
 },[book,initialLocation,onReady,onLocation,onText,onBusy,onError,onNotice,onActivity]);
 useEffect(()=>{zoomRef.current=zoom;rendition.current?.themes.fontSize(String(20*zoom)+"px");},[zoom]);
 useEffect(()=>{themeRef.current=theme;if(rendition.current)applyTheme(rendition.current,theme);},[theme]);
 useEffect(()=>{settingsRef.current=settings;if(rendition.current)applySettings(rendition.current,settings);},[settings]);
 // Highlights are drawn over the text once the book shows, and redrawn when one is added, recoloured or removed.
 useEffect(()=>{
  const r=rendition.current;if(!r||!shown)return;
  const wanted=new Map(highlights.filter(item=>item.cfi).map(item=>[item.cfi!,item]));
  for(const [cfi,key] of drawn.current){const item=wanted.get(cfi);if(!item||item.id+item.color!==key){try{r.annotations.remove(cfi,"highlight");}catch{}drawn.current.delete(cfi);}}
  for(const [cfi,item] of wanted){
   if(drawn.current.has(cfi))continue;
   try{r.annotations.highlight(cfi,{id:item.id},()=>highlightClick.current?.(item.id),"toyota-highlight",{fill:HIGHLIGHT_FILLS[item.color],"fill-opacity":"0.4","mix-blend-mode":"multiply"});drawn.current.set(cfi,item.id+item.color);}catch{}
  }
 },[highlights,shown]);
 // Wide margins pad the frame around the pages, so epub.js lays out pages in the space that is left.
 return <div className="epub-stage" style={{paddingInline:READER_MARGINS[settings.margins].stage}}><div className="epub-pages" ref={container} aria-label={t("EPUB book pages")}/>{settings.ruler&&<div ref={ruler} className="reading-ruler" aria-hidden="true"/>}</div>;
}
