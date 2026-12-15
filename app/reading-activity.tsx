"use client";
import {useMemo,useState} from "react";
import {CalendarDays,Flame,Minus,Timer,TrendingDown,TrendingUp} from "lucide-react";
import type {ReadingRecord} from "@/lib/employee-library";
import {ACTIVITY_LEVELS,activityLevel,localDate,summarizeActivity} from "@/lib/reading-activity.mjs";
import {INTL_LOCALES,type Locale} from "@/lib/i18n.mjs";
import {useDuration} from "./reading-stats";

import {useT} from "./i18n";
const WEEKS=12;
const dayName=(locale:Locale,day:string,options:Intl.DateTimeFormatOptions={weekday:"short",day:"numeric",month:"short"})=>new Intl.DateTimeFormat(INTL_LOCALES[locale],{...options,timeZone:"UTC"}).format(new Date(day+"T00:00:00Z"));

export default function ReadingActivity({records}:{records:Record<string,ReadingRecord>}){
 const {t,tn,locale}=useT(),duration=useDuration();
 const today=localDate();
 const summary=useMemo(()=>summarizeActivity(Object.values(records),today,WEEKS),[records,today]);
 const cells=useMemo(()=>summary.calendar.flat(),[summary]);
 const lastIndex=cells.findIndex(cell=>cell.day===today);
 // The tooltip follows whichever came last: the pointer or keyboard focus.
 const [focused,setFocused]=useState<number|null>(null),[active,setActive]=useState<number|null>(null);
 const tabStop=focused??lastIndex;
 const readToday=(cells[lastIndex]?.seconds||0)>=60;
 const change=summary.thisWeek-summary.lastWeek,ChangeIcon=change>0?TrendingUp:change<0?TrendingDown:Minus;
 // Month names sit above the first week that starts in a new month.
 const months=summary.calendar.map((week,index)=>{const month=week[0].day.slice(0,7);return index===0||month!==summary.calendar[index-1][0].day.slice(0,7)?dayName(locale,week[0].day,{month:"short"}):"";});
 // A label needs about three weeks of room; drop one that the next month's label would run into.
 for(let index=0;index<months.length;index++)if(months[index]&&(months[index+1]||months[index+2]))months[index]="";
 function move(event:React.KeyboardEvent,index:number){
  const step={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7}[event.key];
  const target=step!==undefined?index+step:event.key==="Home"?0:event.key==="End"?lastIndex:null;
  if(target===null)return;
  event.preventDefault();const next=Math.max(0,Math.min(lastIndex,target));setFocused(next);setActive(next);
  (event.currentTarget.parentElement?.children[next] as HTMLElement|undefined)?.focus();
 }
 const tip=active!==null?cells[active]:null;
 return <section className="reading-activity" aria-labelledby="reading-activity-title">
  <div className="reading-activity-heading"><h3 id="reading-activity-title">{t("Your reading rhythm")}</h3><p>{t("Time spent reading while signed in, counted by day. Only you can see it.")}</p></div>
  <div className="reading-activity-body">
   <div className="activity-tiles">
    <div className="activity-tile"><span className="activity-tile-label"><Flame size={16}/> {t("Current streak")}</span><strong>{tn(summary.streak,"{count} day","{count} days")}</strong><small>{summary.streak&&!readToday?t("Read a minute today to keep it going"):tn(summary.longest,"Longest: {count} day","Longest: {count} days")}</small></div>
    <div className="activity-tile"><span className="activity-tile-label"><Timer size={16}/> {t("This week")}</span><strong>{duration(summary.thisWeek)}</strong><small className={change>0?"activity-up":""}><ChangeIcon size={14}/>{change===0?t("Same as last week"):Math.abs(change)<60?(change>0?t("A little more than last week"):t("A little less than last week")):t("{change} vs last week",{change:(change>0?"+":"−")+duration(Math.abs(change))})}</small></div>
    <div className="activity-tile"><span className="activity-tile-label"><CalendarDays size={16}/> {t("Reading days")}</span><strong>{summary.activeDays}</strong><small>{t("In the last {weeks} weeks · {time} in total",{weeks:WEEKS,time:duration(summary.windowSeconds)})}</small></div>
   </div>
   <div className="activity-calendar">
    <div className="activity-months" aria-hidden="true">{months.map((month,index)=><span key={index}>{month}</span>)}</div>
    <div className="activity-grid-wrap">
     <div className="activity-weekdays" aria-hidden="true"><span>{t("Mon")}</span><span/><span>{t("Wed")}</span><span/><span>{t("Fri")}</span><span/><span/></div>
     <div className="activity-grid" role="group" aria-label={t("Reading time per day for the last {weeks} weeks. Use the arrow keys to move between days.",{weeks:WEEKS})} onPointerLeave={()=>setActive(focused)}>
      {cells.map((cell,index)=>cell.future?<span key={cell.day} className="activity-cell is-future" aria-hidden="true"/>:<span key={cell.day} role="img" tabIndex={index===tabStop?0:-1}
       className={"activity-cell level-"+activityLevel(cell.seconds)+(index===active?" is-active":"")+(cell.day===today?" is-today":"")}
       aria-label={`${dayName(locale,cell.day,{weekday:"long",day:"numeric",month:"long"})}: ${cell.seconds?duration(cell.seconds):t("no reading")}`}
       onPointerEnter={()=>setActive(index)} onFocus={()=>{setFocused(index);setActive(index);}} onBlur={()=>{setFocused(null);setActive(null);}} onKeyDown={event=>move(event,index)}/>)}
      {tip&&active!==null&&<div className="activity-tooltip" role="presentation" style={{"--column":Math.floor(active/7),"--row":active%7,"--shift":Math.floor(active/7)<2?"-15%":Math.floor(active/7)>WEEKS-3?"-85%":"-50%"} as React.CSSProperties}><strong>{tip.seconds?duration(tip.seconds):t("No reading")}</strong><span>{dayName(locale,tip.day)}{tip.day===today?" · "+t("today"):""}</span></div>}
     </div>
    </div>
    <div className="activity-legend" aria-hidden="true"><span>{t("Less")}</span><i className="activity-cell level-0"/>{ACTIVITY_LEVELS.map((level,index)=><i key={level.min} className={"activity-cell level-"+(index+1)} title={t(level.label)}/>)}<span>{t("More")}</span></div>
    <p className="activity-scale">{t("Darker days mean more reading: {levels}.",{levels:ACTIVITY_LEVELS.map(level=>t(level.label)).join(", ")})}</p>
   </div>
  </div>
  {summary.days.length>0?<details className="activity-table"><summary>{t("Show daily reading time")}</summary><table><thead><tr><th scope="col">{t("Day")}</th><th scope="col">{t("Reading time")}</th></tr></thead><tbody>{summary.days.slice(0,90).map(entry=><tr key={entry.day}><td>{dayName(locale,entry.day,{weekday:"short",day:"numeric",month:"short",year:"numeric"})}</td><td>{duration(entry.seconds)}</td></tr>)}</tbody></table>{summary.days.length>90&&<p>{t("Showing the latest 90 reading days.")}</p>}</details>
   :<p className="activity-empty">{t("Open a book while signed in and your reading days will start to fill in here.")}</p>}
 </section>;
}
