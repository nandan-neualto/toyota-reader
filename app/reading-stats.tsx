"use client";
// My reading stats (as StoryGraph and Kindle show them), private badges and "Download my data".
// Every figure comes from the employee's own records in this browser; nothing here is shared with anyone.
import {useMemo,useState} from "react";
import {BookOpen,Compass,Download,Flame,Library as LibraryIcon,LoaderCircle,Lock,Moon,Route,Sparkles,Star,Sun,Target,type LucideIcon} from "lucide-react";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import type {BookEntry} from "@/lib/catalog";
import {api} from "@/lib/employee-library";
import {BADGES,earnedBadges,type BadgeIcon,type EarnedBadge} from "@/lib/badges.mjs";
import {readingStats,reviewYear,secondsRead,finishedDay} from "@/lib/reading-stats.mjs";
import {goalProgress} from "@/lib/feedback.mjs";
import {localDate} from "@/lib/reading-activity.mjs";
import {getReadingProgress} from "@/lib/reading-progress.mjs";
import {useT} from "./i18n";

export const badgeIcons:Record<BadgeIcon,LucideIcon>={book:BookOpen,books:LibraryIcon,library:LibraryIcon,flame:Flame,compass:Compass,star:Star,target:Target,route:Route,moon:Moon,sun:Sun};

/** Finds a book by id among the catalogue and the employee's reading history (archived books included). */
export function useBookLookup(library:EmployeeLibrary){
 const {books,historyBooks}=library;
 return useMemo(()=>{const map=new Map<string,BookEntry>();for(const book of historyBooks)map.set(book.id,book);for(const book of books)map.set(book.id,book);return (id:string)=>map.get(id);},[books,historyBooks]);
}

/** The badges this employee has earned, oldest first. */
export function useBadges(library:EmployeeLibrary):EarnedBadge[]{
 const bookOf=useBookLookup(library),{user,records,myReviews,goal,paths}=library;
 return useMemo(()=>user?earnedBadges({records,bookOf,reviews:myReviews,goal:goal?{year:new Date().getFullYear(),books:goal}:null,paths}):[],[user,records,bookOf,myReviews,goal,paths]);
}

/** Reading time in words, in the interface language. */
export function useDuration(){
 const {t,number}=useT();
 return (seconds:number)=>{
  const minutes=Math.round(seconds/60);
  if(seconds>0&&minutes<1)return t("Under 1 min");
  if(minutes<60)return t("{minutes} min",{minutes:number(minutes)});
  const hours=Math.floor(minutes/60),rest=minutes%60;
  return rest?t("{hours} h {minutes} min",{hours:number(hours),minutes:number(rest)}):t("{hours} h",{hours:number(hours)});
 };
}

/** A rounded top for the value axis: 1, 2 or 5 times a power of ten. */
function niceMax(value:number){
 if(value<=0)return 1;
 const power=10**Math.floor(Math.log10(value));
 return ([1,2,5,10].map(step=>step*power).find(step=>step>=value))!;
}

type Column={key:string;label:string;axis:string;value:number;text:string};
/** A single-series column chart: thin columns from one baseline, a tooltip on hover or focus, and a table view. */
export function ColumnChart({id,title,caption,columns,current,topLabel,empty}:{id:string;title:string;caption?:string;columns:Column[];current?:number;topLabel:(value:number)=>string;empty:string}){
 const {t}=useT(),[active,setActive]=useState<number|null>(null);
 const max=Math.max(0,...columns.map(column=>column.value)),top=niceMax(max);
 return <figure className="stats-chart" aria-labelledby={id+"-title"}>
  <figcaption><h4 id={id+"-title"}>{title}</h4>{caption&&<p>{caption}</p>}</figcaption>
  {max===0?<p className="stats-empty">{empty}</p>:<>
   <div className="column-chart" role="list" style={{gridTemplateColumns:`repeat(${columns.length},1fr)`}} onMouseLeave={()=>setActive(null)}>
    <span className="column-chart-top" aria-hidden="true">{topLabel(top)}</span>
    {columns.map((column,index)=><div key={column.key} role="listitem" tabIndex={0} className={"column-slot"+(index===current?" is-current":"")+(index===active?" is-active":"")} aria-label={column.label+": "+column.text} onMouseEnter={()=>setActive(index)} onFocus={()=>setActive(index)} onBlur={()=>setActive(null)}>
     {column.value>0&&<span className="column-bar" style={{height:Math.max(2,column.value/top*100)+"%"}}/>}
     {index===active&&<span className="column-tip" role="tooltip"><span>{column.label}</span><strong>{column.text}</strong></span>}
     <span className="column-axis" aria-hidden="true">{column.axis}</span>
    </div>)}
   </div>
   <details className="stats-table"><summary>{t("Show as a table")}</summary><table><tbody>{columns.map(column=><tr key={column.key}><th scope="row">{column.label}</th><td>{column.text}</td></tr>)}</tbody></table></details>
  </>}
 </figure>;
}

function download(name:string,type:string,text:string){
 const url=URL.createObjectURL(new Blob([text],{type})),anchor=document.createElement("a");
 anchor.href=url;anchor.download=name;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const csvCell=(value:string|number)=>{const text=String(value);return /^[=+\-@\t\r]/.test(text)?`"'${text.replace(/"/g,'""')}"`:/[",\n]/.test(text)?`"${text.replace(/"/g,'""')}"`:text;};

/** Download my data: everything the library keeps about the employee (JSON), or their reading history (CSV). */
export function DataDownload({library}:{library:EmployeeLibrary}){
 const {t}=useT(),bookOf=useBookLookup(library),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 async function everything(){
  setBusy(true);setMessage("");
  try{await library.flush();const data=await api<Record<string,unknown>>("/api/me/export");download(`my-library-data-${localDate()}.json`,"application/json",JSON.stringify(data,null,2));setMessage(t("Your data is ready in your browser’s downloads."));}
  catch{setMessage(t("The download could not start. Please try again."));}
  finally{setBusy(false);}
 }
 function history(){
  const ratings=new Map(library.myReviews.map(review=>[review.bookId,review.rating]));
  const rows=Object.entries(library.records).filter(([,record])=>record.started||record.completed).map(([id,record])=>{
   const book=bookOf(id),progress=getReadingProgress(record,book?.format==="pdf"?"pdf":"epub",record.total||book?.pages||0);
   return [book?.title||id,book?.author||"",book?.format||"",record.started||record.completed?"yes":"no",record.completed?"yes":"no",finishedDay(record),Math.round(progress.percent),Math.round(secondsRead(record)/60),record.lastReadAt?record.lastReadAt.slice(0,10):"",ratings.get(id)??""];
  });
  const head=[t("Title"),t("Author"),t("Format"),t("Started"),t("Finished"),t("Finished on"),t("Percent read"),t("Minutes read"),t("Last read"),t("Your rating")];
  download(`my-reading-history-${localDate()}.csv`,"text/csv;charset=utf-8","﻿"+[head,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n");
  setMessage(t("Your reading history is ready in your browser’s downloads."));
 }
 return <div className="data-download">
  <h3>{t("Download my data")}</h3>
  <p>{t("A copy of what the library keeps for your account: reading progress, notes, highlights, bookmarks, ratings, suggestions, lists, follows, goals and loans.")}</p>
  <div className="data-download-actions">
   <button type="button" className="toolbar-button" disabled={busy} onClick={()=>void everything()}>{busy?<LoaderCircle size={16} className="reader-spinner"/>:<Download size={16}/>} {t("All my data (JSON)")}</button>
   <button type="button" className="toolbar-button" onClick={history}><Download size={16}/> {t("Reading history (CSV)")}</button>
  </div>
  {message&&<p className="data-download-note" role="status">{message}</p>}
 </div>;
}

export function BadgeGrid({earned}:{earned:EarnedBadge[]}){
 const {t,date}=useT(),on=new Map(earned.map(badge=>[badge.id,badge.earnedAt]));
 return <section className="badge-section" aria-labelledby="badges-title">
  <h3 id="badges-title">{t("Badges")} <span>{t("{count} of {total}",{count:earned.length,total:BADGES.length})}</span></h3>
  <p className="badge-intro">{t("Only you can see your badges.")}</p>
  <ul className="badge-grid">{BADGES.map(badge=>{const day=on.get(badge.id),Icon=badgeIcons[badge.icon];return <li key={badge.id} className={"badge"+(day?" is-earned":"")}>
   <span className="badge-icon" aria-hidden="true">{day?<Icon size={22}/>:<Lock size={18}/>}</span>
   <span><strong>{t(badge.name)}</strong><small>{t(badge.description)}</small>{day&&<small className="badge-date">{t("Earned {date}",{date:date(day+"T12:00:00",{day:"numeric",month:"short",year:"numeric"})})}</small>}</span>
  </li>;})}</ul>
 </section>;
}

/** The Stats tab in My progress. */
export function StatsView({library,onYearReview}:{library:EmployeeLibrary;onYearReview:(year:number)=>void}){
 const {t,tn,date,number}=useT(),duration=useDuration(),bookOf=useBookLookup(library),badges=useBadges(library);
 const today=localDate(),stats=useMemo(()=>readingStats(library.records,bookOf,today),[library.records,bookOf,today]);
 const goal=goalProgress(library.goal,stats.finishedThisYear,new Date()),season=reviewYear(today);
 const month=Number(today.slice(5,7))-1,monthDay=(index:number)=>new Date(stats.year,index,1);
 const monthColumns=stats.finishedByMonth.map((count,index)=>({key:String(index),label:date(monthDay(index),{month:"long"}),axis:date(monthDay(index),{month:"narrow"}),value:count,text:tn(count,"{count} book","{count} books")}));
 const weekColumns=stats.weeks.map((week,index)=>({key:week.start,label:t("Week of {date}",{date:date(week.start+"T12:00:00",{day:"numeric",month:"short"})}),axis:index%4===0?date(week.start+"T12:00:00",{day:"numeric",month:"short"}):"",value:Math.round(week.seconds/60),text:duration(week.seconds)}));
 const topCollection=Math.max(1,...stats.collections.map(item=>item.seconds));
 return <div className="stats-view">
  {season&&<button type="button" className="year-review-entry" onClick={()=>onYearReview(season)}><Sparkles size={20} aria-hidden="true"/><span><strong>{t("Your {year} in books",{year:String(season)})}</strong><small>{t("A look back at your reading year.")}</small></span></button>}
  <div className="stats-hero">
   <div><span className="stats-label">{t("Books finished in {year}",{year:String(stats.year)})}</span><strong className="stats-hero-value">{number(stats.finishedThisYear)}</strong>{goal&&<span className="stats-goal">{goal.done?t("Goal of {goal} reached",{goal:number(goal.goal)}):t("Goal: {goal} · {percent}% there",{goal:number(goal.goal),percent:number(goal.percent)})}</span>}</div>
   <dl className="stats-tiles">
    <div><dt>{t("Time reading")}</dt><dd>{duration(stats.totalSeconds)}</dd></div>
    <div><dt>{t("Current streak")}</dt><dd>{tn(stats.streak,"{count} day","{count} days")}</dd></div>
    <div><dt>{t("Longest streak")}</dt><dd>{tn(stats.longest,"{count} day","{count} days")}</dd></div>
    <div><dt>{t("Books finished, all time")}</dt><dd>{number(stats.finishedAllTime)}</dd></div>
   </dl>
  </div>
  <div className="stats-charts">
   <ColumnChart id="stats-months" title={t("Books finished each month in {year}",{year:String(stats.year)})} columns={monthColumns} current={month} topLabel={value=>number(value)} empty={t("Finished books appear here. Mark a book as completed from its reading space.")}/>
   <ColumnChart id="stats-weeks" title={t("Minutes read each week")} caption={t("The last 12 weeks.")} columns={weekColumns} current={weekColumns.length-1} topLabel={value=>t("{minutes} min",{minutes:number(value)})} empty={t("Reading time appears here once you’ve read for a minute or more.")}/>
  </div>
  <section className="stats-collections" aria-labelledby="stats-collections-title">
   <h4 id="stats-collections-title">{t("Time by collection")}</h4>
   {stats.collections.length?<ul>{stats.collections.map(item=><li key={item.name}><span className="stats-collection-name">{item.other?t("Other"):t(item.name)}</span><span className="stats-collection-track" aria-hidden="true"><span style={{width:Math.max(1,item.seconds/topCollection*100)+"%"}}/></span><span className="stats-collection-value">{duration(item.seconds)}</span></li>)}</ul>
    :<p className="stats-empty">{t("Reading time appears here once you’ve read for a minute or more.")}</p>}
  </section>
  <BadgeGrid earned={badges}/>
  <DataDownload library={library}/>
 </div>;
}
