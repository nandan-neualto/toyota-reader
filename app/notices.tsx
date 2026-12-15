"use client";
// The notices bell, as Libby and Koha have: answers to suggestions, copies ready to collect, books colleagues recommend,
// new books by followed authors and in followed collections, new learning paths, and loans that are due.
// Also the book page's Follow and Recommend controls, which feed it.
import {useEffect,useState} from "react";
import {Award,Bell,BellOff,BellRing,BookOpen,CalendarClock,CheckCheck,Lightbulb,LoaderCircle,Route,Send,Sparkles,UserRound,X} from "lucide-react";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import type {BookEntry} from "@/lib/catalog";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {loanReminders,type LoanReminder} from "@/lib/lending.mjs";
import {SUGGESTION_LABELS} from "@/lib/feedback.mjs";
import {NOTE_LENGTH,type Notice} from "@/lib/notifications.mjs";
import {msg} from "@/lib/i18n.mjs";
import {useT} from "./i18n";
import {useBadges} from "./reading-stats";
import {BADGES,type EarnedBadge} from "@/lib/badges.mjs";
import {addDays,localDate} from "@/lib/reading-activity.mjs";

const icons:Record<string,typeof Bell>={suggestion:Lightbulb,ready:BookOpen,recommend:UserRound,"new-book":Sparkles,path:Route};
const reminderText={"due-soon":msg("“{title}” is due back {date}"),overdue:msg("“{title}” is overdue. Return it so colleagues can borrow it."),"collect-soon":msg("Collect “{title}” by {date}")};

/** “3 hours ago”, in the reader's language. */
function useAgo(){
 const {locale,t}=useT();
 return (iso:string)=>{
  const seconds=(Date.parse(iso)-Date.now())/1000,units:[Intl.RelativeTimeFormatUnit,number][]=[["day",86400],["hour",3600],["minute",60]];
  const format=new Intl.RelativeTimeFormat(locale,{numeric:"auto"});
  for(const [unit,size] of units)if(Math.abs(seconds)>=size)return format.format(Math.round(seconds/size),unit);
  return t("Just now");
 };
}

type BellProps={library:EmployeeLibrary;books:BookEntry[];onOpenBook:(book:BookEntry)=>void;onOpenList:(id:string)=>void;onOpenBadges?:()=>void};

/**
 * Badges earned in the last two weeks that the employee hasn't seen yet. Badges are worked out in the browser, so
 * "seen" is kept on this device; older badges never arrive as news, so a long reading history doesn't flood the bell.
 */
function useNewBadges(library:EmployeeLibrary):[EarnedBadge[],(ids:string[])=>void]{
 const badges=useBadges(library),id=library.user?.id||"",[seen,setSeen]=useState<{id:string;list:string[]}>({id:"",list:[]});
 useEffect(()=>{if(!id)return;const timer=setTimeout(()=>{let list:string[]=[];try{const saved=JSON.parse(localStorage.getItem("toyota-library-badges-seen:"+id)||"[]");if(Array.isArray(saved))list=saved.filter(item=>typeof item==="string");}catch{}setSeen({id,list});},0);return()=>clearTimeout(timer);},[id]);
 const since=addDays(localDate(),-14),ready=seen.id===id&&!!id;
 const fresh=ready?badges.filter(badge=>badge.earnedAt>=since&&!seen.list.includes(badge.id)):[];
 function markSeen(ids:string[]){
  const list=[...new Set([...seen.list,...ids])];setSeen({id,list});
  try{localStorage.setItem("toyota-library-badges-seen:"+id,JSON.stringify(list));}catch{}
 }
 return [fresh,markSeen];
}

export function NoticeBell({library,books,onOpenBook,onOpenList,onOpenBadges}:BellProps){
 const {t,date}=useT(),ago=useAgo(),[open,setOpen]=useState(false),[badges,markBadgesSeen]=useNewBadges(library);
 const byId=new Map(books.map(book=>[book.id,book])),notices=library.notices.notices;
 const reminders=loanReminders(library.loans).filter(item=>byId.has(item.loan.bookId));
 const count=library.notices.unread+reminders.length+badges.length;
 const day=(iso?:string)=>iso?date(iso,{weekday:"short",day:"numeric",month:"short"}):"";
 function choose(notice:Notice){
  if(!notice.read)void library.markNoticesRead([notice.id]);
  const book=notice.bookId?byId.get(notice.bookId):undefined;
  if(book){setOpen(false);onOpenBook(book);}else if(notice.listId){setOpen(false);onOpenList(notice.listId);}
 }
 function remind(item:LoanReminder){const book=byId.get(item.loan.bookId);if(book){setOpen(false);onOpenBook(book);}}
 const detail=(notice:Notice)=>notice.kind==="recommend"&&notice.vars.note?`“${notice.vars.note}”`:notice.kind==="suggestion"&&notice.vars.status in SUGGESTION_LABELS?t(SUGGESTION_LABELS[notice.vars.status as keyof typeof SUGGESTION_LABELS]):"";
 return <Popover open={open} onOpenChange={setOpen}>
  <PopoverTrigger asChild><button className="icon-button notice-bell" aria-label={count?t("Notices, {count} new",{count}):t("Notices")} title={t("Notices")}>{count?<BellRing size={20}/>:<Bell size={20}/>}{count>0&&<span className="notice-count" aria-hidden="true">{count>9?"9+":count}</span>}</button></PopoverTrigger>
  <PopoverContent align="end" className="notice-panel">
   <div className="notice-panel-heading"><h2>{t("Notices")}</h2>{(library.notices.unread>0||badges.length>0)&&<button className="link-button" onClick={()=>{markBadgesSeen(badges.map(badge=>badge.id));if(library.notices.unread>0)void library.markNoticesRead("all");}}><CheckCheck size={15}/> {t("Mark all as read")}</button>}</div>
   {badges.length>0&&<ul className="notice-list is-badges" aria-label={t("Badges")}>{badges.map(earned=>{const badge=BADGES.find(item=>item.id===earned.id);return badge&&<li key={earned.id}><button className="notice-item is-unread is-badge" onClick={()=>{markBadgesSeen([earned.id]);setOpen(false);onOpenBadges?.();}}><Award size={18} aria-hidden="true"/><span><strong>{t("You earned a badge: {name}",{name:t(badge.name)})}</strong><small>{t(badge.description)}</small></span></button></li>;})}</ul>}
   {reminders.length>0&&<ul className="notice-list is-reminders" aria-label={t("Loans")}>{reminders.map(item=><li key={item.loan.id}><button className={"notice-item is-"+item.kind} onClick={()=>remind(item)}><CalendarClock size={18} aria-hidden="true"/><span><strong>{t(reminderText[item.kind],{title:byId.get(item.loan.bookId)?.title||"",date:day(item.loan.dueAt)})}</strong></span></button></li>)}</ul>}
   {notices.length?<ul className="notice-list">{notices.map(notice=>{const Icon=icons[notice.kind]||Bell,note=detail(notice);return <li key={notice.id}><button className={"notice-item"+(notice.read?"":" is-unread")} onClick={()=>choose(notice)}><Icon size={18} aria-hidden="true"/><span><strong>{t(notice.title,notice.vars)}</strong>{note&&<em>{note}</em>}<small>{ago(notice.createdAt)}</small></span>{!notice.read&&<span className="notice-dot"><span className="sr-only">{t("New")}</span></span>}</button></li>;})}</ul>
    :!reminders.length&&!badges.length&&<p className="notice-empty">{t("Nothing new. Follow an author or a collection from a book’s page to hear when new books arrive.")}</p>}
   <p className="notice-footnote">{t("Notices are kept for 90 days.")}</p>
  </PopoverContent>
 </Popover>;
}

/** Follow the book's author or collection, to hear about new books. */
export function FollowButtons({book,library}:{book:BookEntry;library:EmployeeLibrary}){
 const {t}=useT(),[busy,setBusy]=useState(""),[error,setError]=useState("");
 const collection=book.category||"General",items=[{kind:"author" as const,value:book.author,label:t("Follow {name}",{name:book.author}),on:t("Following {name}",{name:book.author})},{kind:"collection" as const,value:collection,label:t("Follow {name}",{name:collection}),on:t("Following {name}",{name:collection})}].filter(item=>item.value);
 const following=(kind:string,value:string)=>library.follows.some(item=>item.kind===kind&&item.value===value);
 async function toggle(kind:"author"|"collection",value:string){setBusy(kind);setError("");try{await library.toggleFollow({kind,value});}catch(cause){setError(t(cause instanceof Error?cause.message:"Could not change what you follow. Try again."));}finally{setBusy("");}}
 return <div className="details-follow" role="group" aria-label={t("Hear about new books")}>
  {items.map(item=>{const on=following(item.kind,item.value);return <button key={item.kind} type="button" className={"toolbar-button"+(on?" is-on":"")} aria-pressed={on} disabled={!!busy} onClick={()=>void toggle(item.kind,item.value)}>{busy===item.kind?<LoaderCircle size={15} className="reader-spinner"/>:on?<BellOff size={15}/>:<Bell size={15}/>} <span>{on?item.on:item.label}</span></button>;})}
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}
 </div>;
}

/** Recommend the book to a colleague by employee ID, with an optional note. */
export function RecommendPanel({book,library,onClose}:{book:BookEntry;library:EmployeeLibrary;onClose:()=>void}){
 const {t}=useT(),[employeeId,setEmployeeId]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[sent,setSent]=useState("");
 async function send(event:React.FormEvent){
  event.preventDefault();if(!employeeId.trim())return;setBusy(true);setError("");setSent("");
  try{await library.recommend({employeeId:employeeId.trim(),bookId:book.id,note});setSent(t("Sent. {id} will see it in their notices.",{id:employeeId.trim().toUpperCase()}));setEmployeeId("");setNote("");}
  catch(cause){setError(t(cause instanceof Error?cause.message:"The recommendation could not be sent. Try again."));}finally{setBusy(false);}
 }
 return <form className="add-to-list recommend-panel" onSubmit={send} aria-labelledby="recommend-title">
  <div className="add-to-list-heading"><h3 id="recommend-title">{t("Recommend to a colleague")}</h3><button type="button" className="icon-button" aria-label={t("Close")} onClick={onClose}><X size={16}/></button></div>
  <label>{t("Colleague’s employee ID")}<input value={employeeId} maxLength={40} autoComplete="off" required onChange={event=>setEmployeeId(event.target.value)} disabled={busy}/></label>
  <label><span>{t("Note")} <small>{t("(optional)")}</small></span><textarea rows={2} maxLength={NOTE_LENGTH} value={note} placeholder={t("Why they might like it")} onChange={event=>setNote(event.target.value)} disabled={busy}/></label>
  <div className="recommend-actions"><small>{t("They see your first name and last initial.")}</small><button className="toolbar-button" disabled={busy||!employeeId.trim()}>{busy?<LoaderCircle size={15} className="reader-spinner"/>:<Send size={15}/>} {t("Send")}</button></div>
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}{sent&&<p className="shelf-notice" role="status">{sent}</p>}
 </form>;
}
