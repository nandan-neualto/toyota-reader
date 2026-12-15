"use client";
// "Your year in books", as Goodreads and StoryGraph show it: a few cards about the employee's reading year,
// ending on a summary they can save as an image or print. Private: it is made in this browser from their own records.
import {useMemo,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,Download,Printer,Sparkles,Star} from "lucide-react";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {BADGES} from "@/lib/badges.mjs";
import {yearInReview} from "@/lib/reading-stats.mjs";
import {useT} from "./i18n";
import {badgeIcons,useBadges,useBookLookup,useDuration} from "./reading-stats";

type Card={key:string;eyebrow:string;value:string;detail?:string;extra?:React.ReactNode};

export function YearReview({library,year,onClose}:{library:EmployeeLibrary;year:number;onClose:()=>void}){
 const {t,tn,date,number}=useT(),duration=useDuration(),bookOf=useBookLookup(library),badges=useBadges(library);
 const review=useMemo(()=>yearInReview({records:library.records,bookOf,reviews:library.myReviews,badges,year}),[library.records,bookOf,library.myReviews,badges,year]);
 const [index,setIndex]=useState(0),swipe=useRef<number|null>(null);
 const finishedBooks=review.finished.map(id=>bookOf(id)).filter(book=>!!book);
 const favourite=review.favourite?bookOf(review.favourite.bookId):undefined;
 const monthName=review.busiestMonth>=0?date(new Date(year,review.busiestMonth,1),{month:"long"}):"";
 const earned=BADGES.filter(badge=>review.badges.includes(badge.id));
 const yearText=String(year);
 const cards:Card[]=[
  {key:"intro",eyebrow:t("Your {year} in books",{year:yearText}),value:library.user?.name.split(" ")[0]||"",detail:t("Here’s your reading year, made just for you. Only you can see it.")},
  {key:"finished",eyebrow:t("Books finished"),value:number(review.finished.length),detail:review.finished.length?tn(review.finished.length,"You finished {count} book this year.","You finished {count} books this year."):t("No finished books yet. There’s still time."),
   extra:finishedBooks.length>0&&<ul className="year-covers" aria-label={t("Books finished")}>{finishedBooks.slice(0,8).map(book=><li key={book.id} title={book.title}>{book.cover?<img src={book.cover} alt={book.title}/>:<span>{book.title}</span>}</li>)}</ul>},
  {key:"time",eyebrow:t("Time reading"),value:duration(review.totalSeconds),detail:tn(review.activeDays,"Across {count} day of reading.","Across {count} days of reading.")},
  ...(review.busiestMonth>=0?[{key:"month",eyebrow:t("Your busiest month"),value:monthName,detail:t("{time} of reading.",{time:duration(review.busiestSeconds)})}]:[]),
  ...(review.topCollection?[{key:"collection",eyebrow:t("Your top collection"),value:t(review.topCollection),detail:t("Where you spent the most reading time.")}]:[]),
  ...(review.longestStreak>1?[{key:"streak",eyebrow:t("Longest streak"),value:tn(review.longestStreak,"{count} day","{count} days"),detail:t("Days in a row with some reading.")}]:[]),
  ...(favourite&&review.favourite?[{key:"favourite",eyebrow:t("Your highest rated"),value:favourite.title,detail:favourite.author,extra:<span className="year-stars" aria-label={t("{count} out of 5 stars",{count:review.favourite.rating})}>{Array.from({length:5},(_,star)=><Star key={star} size={22} fill={star<review.favourite!.rating?"currentColor":"none"} aria-hidden="true"/>)}</span>}]:[]),
  ...(review.ratings?[{key:"ratings",eyebrow:t("Ratings"),value:number(review.ratings),detail:review.reviewsWritten?tn(review.reviewsWritten,"Including {count} written review. Thank you.","Including {count} written reviews. Thank you."):t("Your ratings help colleagues choose.")}]:[]),
  ...(earned.length?[{key:"badges",eyebrow:t("Badges earned"),value:number(earned.length),extra:<ul className="year-badges">{earned.map(badge=>{const Icon=badgeIcons[badge.icon];return <li key={badge.id}><Icon size={18} aria-hidden="true"/>{t(badge.name)}</li>;})}</ul>}]:[]),
 ];
 const summary=[
  [t("Books finished"),number(review.finished.length)],[t("Time reading"),duration(review.totalSeconds)],
  ...(monthName?[[t("Busiest month"),monthName]]:[]),...(review.topCollection?[[t("Top collection"),t(review.topCollection)]]:[]),
  ...(review.longestStreak>1?[[t("Longest streak"),tn(review.longestStreak,"{count} day","{count} days")]]:[]),...(earned.length?[[t("Badges earned"),number(earned.length)]]:[]),
 ];
 const last=cards.length,atSummary=index>=last,step=(by:number)=>setIndex(value=>Math.min(last,Math.max(0,value+by)));
 function saveImage(){
  const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext("2d");if(!ctx)return;
  const fill=ctx.createLinearGradient(0,0,1080,1350);fill.addColorStop(0,"#2500ab");fill.addColorStop(1,"#5b3fd6");ctx.fillStyle=fill;ctx.fillRect(0,0,1080,1350);
  const face="Inter, 'Noto Sans Devanagari', 'Noto Sans Kannada', Arial, sans-serif";
  ctx.fillStyle="#ffffff";ctx.font=`600 40px ${face}`;ctx.fillText(t("Toyota Employee Library"),90,140);
  ctx.font=`700 84px ${face}`;ctx.fillText(t("Your {year} in books",{year:yearText}),90,260,900);
  summary.forEach(([label,value],row)=>{const y=420+row*140;ctx.globalAlpha=.75;ctx.font=`500 36px ${face}`;ctx.fillText(label,90,y,900);ctx.globalAlpha=1;ctx.font=`700 64px ${face}`;ctx.fillText(value,90,y+70,900);});
  ctx.globalAlpha=.7;ctx.font=`500 30px ${face}`;ctx.fillText(library.user?.name||"",90,1270,900);ctx.globalAlpha=1;
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),anchor=document.createElement("a");anchor.href=url;anchor.download=`my-${year}-in-books.png`;document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);},"image/png");
 }
 const card=cards[index];
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
  <DialogContent className="year-review" onKeyDown={event=>{if(event.key==="ArrowRight"){event.preventDefault();step(1);}if(event.key==="ArrowLeft"){event.preventDefault();step(-1);}}}>
   <DialogTitle className="sr-only">{t("Your {year} in books",{year:yearText})}</DialogTitle>
   <DialogDescription className="sr-only">{t("Use the arrow keys or the buttons to move between cards.")}</DialogDescription>
   <div className="year-card-stage" onTouchStart={event=>{swipe.current=event.touches[0]?.clientX??null;}} onTouchEnd={event=>{const start=swipe.current,end=event.changedTouches[0]?.clientX;swipe.current=null;if(start!==null&&end!==undefined&&Math.abs(end-start)>50)step(end<start?1:-1);}}>
    {!atSummary&&card?<section key={card.key} className={"year-card year-card-"+card.key} aria-live="polite">
     {card.key==="intro"&&<Sparkles size={34} aria-hidden="true"/>}
     <p className="year-eyebrow">{card.eyebrow}</p>
     <p className="year-value">{card.value}</p>
     {card.detail&&<p className="year-detail">{card.detail}</p>}
     {card.extra}
    </section>
    :<section className="year-card year-summary year-review-print" aria-live="polite">
     <p className="year-eyebrow">{t("Toyota Employee Library")}</p>
     <p className="year-value">{t("Your {year} in books",{year:yearText})}</p>
     <dl>{summary.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
     <div className="year-summary-actions"><button type="button" className="toolbar-button" onClick={saveImage}><Download size={16}/> {t("Save as image")}</button><button type="button" className="toolbar-button" onClick={()=>window.print()}><Printer size={16}/> {t("Print")}</button></div>
    </section>}
   </div>
   <div className="year-nav">
    <button type="button" className="icon-button" aria-label={t("Previous card")} disabled={index===0} onClick={()=>step(-1)}><ChevronLeft size={20}/></button>
    <ol className="year-dots" aria-label={t("Cards")}>{Array.from({length:last+1},(_,dot)=><li key={dot}><button type="button" aria-label={t("Card {number} of {total}",{number:dot+1,total:last+1})} aria-current={dot===index?"step":undefined} onClick={()=>setIndex(dot)}/></li>)}</ol>
    <button type="button" className="icon-button" aria-label={t("Next card")} disabled={atSummary} onClick={()=>step(1)}><ChevronRight size={20}/></button>
   </div>
  </DialogContent>
 </Dialog>;
}
