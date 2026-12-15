"use client";

import {useId, useMemo, useState} from "react";
import {ArrowUpRight, BookOpen, BookmarkPlus, CalendarDays, CheckCircle2, CloudCheck, CloudUpload, Heart, History, LoaderCircle, ShieldCheck, TriangleAlert, UserRound} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogTitle} from "@/components/ui/dialog";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import type {BookEntry} from "@/lib/catalog";
import type {ReadingRecord} from "@/lib/employee-library";
import {formatProgress, getReadingProgress} from "@/lib/reading-progress.mjs";
import {isGoalDate} from "@/lib/reading-plans.mjs";
import ReadingActivity from "./reading-activity";
import {MyLists} from "./book-lists";
import {StatsView} from "./reading-stats";
import {YearReview} from "./year-review";
import {ShareDialog,shareUrl} from "./share-dialog";
import {useT,type Translator} from "./i18n";

type Props = {library:EmployeeLibrary; onOpenBook:(book:BookEntry)=>void; onClose:()=>void; initialView?:"books"|"lists"|"stats"};
type Shelf = "reading" | "later" | "completed" | "goals" | "overdue" | "all";
type Sort = "recent" | "progress" | "title" | "goal";
type HistoryEntry = {id:string; book?:BookEntry; record:ReadingRecord};

function lastReadLabel(value:string|null|undefined,{t,date}:Translator){
 if(!value)return t("Not opened yet");
 const when=new Date(value);
 if(!Number.isFinite(when.getTime()))return t("Last read date unavailable");
 return date(when);
}
function todayDate(){
 const date=new Date();
 return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
function goalDateLabel(value:string,{date}:Translator){
 return date(new Date(`${value}T12:00:00`));
}

function ReadingPlan({entry,today,onChange}:{entry:HistoryEntry;today:string;onChange:(change:Partial<ReadingRecord>)=>void}){
 const translator=useT(),{t}=translator;
 const inputId=useId(),[editing,setEditing]=useState(false),[draft,setDraft]=useState("");
 const {record,book}=entry,goal=record.goalDate||"",overdue=!!goal&&!record.completed&&goal<today;
 const when=goal?goalDateLabel(goal,translator):"",label=!goal?"":record.completed?t("Completed · target {date}",{date:when}):overdue?t("Target passed {date}",{date:when}):goal===today?t("Your target is today, {date}",{date:when}):t("Finish by {date}",{date:when});
 return <div className="reading-plan">
  <div className="reading-plan-summary"><CalendarDays size={16}/><span className={overdue?"is-overdue":""}>{label}</span>{book&&!editing&&<button type="button" className="reading-plan-edit" aria-label={goal?t("Change personal target: {title}",{title:book.title}):t("Set personal target: {title}",{title:book.title})} onClick={()=>{setDraft(goal);setEditing(true);}}>{goal?t("Change target"):t("Set target")}</button>}</div>
  {editing&&<form className="reading-plan-form" onSubmit={event=>{event.preventDefault();if(!draft||!isGoalDate(draft))return;onChange({goalDate:draft});setEditing(false);}}>
   <label htmlFor={inputId}>{t("Your finish-by date")}</label><input id={inputId} type="date" value={draft} required min="0001-01-01" max="9999-12-31" onChange={event=>setDraft(event.target.value)} aria-describedby={`${inputId}-help`}/>
   <p id={`${inputId}-help`}>{t("A personal target you can change at any time. It never marks a book completed.")}</p>
   <div className="reading-plan-form-actions"><button type="submit" className="toolbar-button" disabled={!draft}>{t("Save target")}</button><button type="button" className="toolbar-button" onClick={()=>setEditing(false)}>{t("Cancel")}</button>{goal&&<button type="button" className="reading-plan-remove" onClick={()=>{onChange({goalDate:""});setEditing(false);}}>{t("Remove target")}</button>}</div>
  </form>}
 </div>;
}

function ProgressDetail({entry}:{entry:HistoryEntry}){
 const {t}=useT();
 const {book,record}=entry;
 if(!record.started&&!record.completed)return <div className="reading-history-progress reading-history-not-started"><BookOpen size={19}/><strong>{t("Ready when you are")}</strong><p>{t("Open this book to begin tracking your reading progress.")}</p></div>;
 const format=book?.format||(record.total>0?"pdf":"epub");
 const progress=getReadingProgress(record,format,book?.pages);
 const trackedPages=format==="pdf"&&progress.tracked&&progress.pagesRead!==null;
 const label=trackedPages?t("Pages opened"):format==="pdf"?t("Saved reading position"):t("Reading position");
 const percent=t(formatProgress(progress.percent)),summary=trackedPages?t("{opened} of {total} pages opened",{opened:progress.pagesRead??0,total:progress.total}):format==="pdf"||!progress.tracked?t("{percent} saved position",{percent}):t("{percent} furthest position",{percent});
 return <div className="reading-history-progress">
  <div className="reading-history-progress-heading"><span>{label}</span><strong>{t(formatProgress(progress.percent))}</strong></div>
  <div className="reading-history-meter" role="progressbar" aria-label={`${book?.title||t("Unavailable book")}: ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.percent*10)/10} aria-valuetext={summary}><span style={{width:`${progress.percent}%`}}/></div>
  {(trackedPages||format==="pdf")&&<p>{trackedPages?t("{opened} of {total} pages",{opened:progress.pagesRead??0,total:progress.total}):t("Page coverage has not been tracked yet.")}</p>}
 </div>;
}

export default function ReadingDashboard({library,onOpenBook,onClose,initialView="books"}:Props){
 const [shelf,setShelf]=useState<Shelf>("all"),[sort,setSort]=useState<Sort>("recent"),[visible,setVisible]=useState(24);
 const translator=useT(),{t,tn}=translator,[view,setView]=useState<"books"|"lists"|"stats">(initialView),[yearReview,setYearReview]=useState<number|null>(null),[sharing,setSharing]=useState<{title:string;url:string}|null>(null);
 const today=todayDate();
 const books=useMemo(()=>new Map([...library.historyBooks,...library.books].map(book=>[book.id,book])),[library.books,library.historyBooks]);
 const availableIds=useMemo(()=>new Set(library.books.filter(book=>book.active!==false).map(book=>book.id)),[library.books]);
 const entries=useMemo(()=>Object.entries(library.records).filter(([,record])=>record.started||record.completed||record.favorite||record.readLater||!!record.goalDate||!!record.notes||!!record.bookmarks?.length||!!record.highlights?.length).map(([id,record]):HistoryEntry=>({id,record,book:books.get(id)})),[library.records,books]);
 const counts=useMemo(()=>entries.reduce((result,{record})=>{
  if(record.started||record.completed)result.started++;
  if(record.started&&!record.completed)result.reading++;
  if(record.completed)result.completed++;
  if(record.favorite)result.favorites++;
  if(record.readLater)result.later++;
  if(record.goalDate&&!record.completed){result.goals++;if(record.goalDate<today)result.overdue++;else result.upcoming++;}
  return result;
 },{started:0,reading:0,completed:0,favorites:0,later:0,goals:0,overdue:0,upcoming:0}),[entries,today]);
 const filtered=useMemo(()=>entries.filter(({record})=>{
  if(shelf==="all")return true;
  if(shelf==="completed")return record.completed;
  if(shelf==="later")return record.readLater;
  if(shelf==="goals")return !!record.goalDate&&!record.completed;
  if(shelf==="overdue")return !!record.goalDate&&!record.completed&&record.goalDate<today;
  return record.started&&!record.completed;
 }).sort((a,b)=>{
  if(sort==="goal"){
   const difference=(a.record.goalDate||"9999-99-99").localeCompare(b.record.goalDate||"9999-99-99");
   if(difference)return difference;
  }
  if(sort==="progress"){
   const aProgress=getReadingProgress(a.record,a.book?.format||(a.record.total>0?"pdf":"epub"),a.book?.pages);
   const bProgress=getReadingProgress(b.record,b.book?.format||(b.record.total>0?"pdf":"epub"),b.book?.pages);
   if(bProgress.percent!==aProgress.percent)return bProgress.percent-aProgress.percent;
  }
  if(sort==="recent"){
   const difference=(b.record.lastReadAt||"").localeCompare(a.record.lastReadAt||"");
   if(difference)return difference;
  }
  return (a.book?.title||a.id).localeCompare(b.book?.title||b.id);
 }),[entries,shelf,sort,today]);
 const hasConflicts=Object.keys(library.conflicts).length>0;
 const status=hasConflicts?t("Reading records need your attention"):library.syncing?t("Saving to your account…"):library.pendingCount?library.deviceSaved?t("Saved on this device"):t("Waiting to save your changes"):t("Saved to your account");
 const statusDetail=hasConflicts?t("Resolve the newer records in your library before they can sync."):library.pendingCount?library.deviceSaved?tn(library.pendingCount,"{count} book has changes waiting for server confirmation.","{count} books have changes waiting for server confirmation."):t("Device storage is unavailable. Keep this tab open until the server confirms your changes."):library.syncing?t("Keep this page open while your reading records reach the server."):t("Your progress, read-later list and personal targets will be here next time you sign in.");
 const StatusIcon=hasConflicts||library.pendingCount&&!library.deviceSaved?TriangleAlert:library.syncing?LoaderCircle:library.pendingCount?CloudUpload:CloudCheck;
 const warning=hasConflicts||!!library.pendingCount;
 if(!library.user)return null;
 function changeRecord(id:string,change:Partial<ReadingRecord>){library.update(id,change);void library.flush();}
 function openBook(book:BookEntry){onClose();onOpenBook(book);}
 function showShelf(value:Shelf){setShelf(value);setVisible(24);}
 const shelfLabels:Record<Shelf,string>={all:"in your reading record",reading:"in progress",later:"saved for later",completed:"marked completed",goals:"with a personal target",overdue:"past your personal target"};
 const emptyTitles:Record<Shelf,string>={all:t("Make your first book part of your record."),reading:t("A new chapter is waiting."),later:t("Make room for your next read."),completed:t("Your finished books will appear here."),goals:t("Read at your own pace."),overdue:t("No personal targets have passed.")};
 const emptyDescriptions:Record<Shelf,string>={all:t("Open a book or save one for later from the library to start your reading record."),reading:t("Open a book from the library. Your saved position and progress will appear here."),later:t("Use Read later on a book to build your personal reading list without opening it."),completed:t("Use Mark completed when you finish a book. Your page progress remains available."),goals:t("Set a finish-by date on any book in All my books. Targets are yours to change or remove."),overdue:t("Your unfinished books with a target before today will appear here. You can adjust a target whenever you need.")};
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}><DialogContent className="reading-dashboard">
  <header className="reading-dashboard-heading"><span className="reading-dashboard-kicker"><History size={15}/> {t("Your employee account")}</span><DialogTitle>{t("My reading progress")}</DialogTitle><DialogDescription>{t("Your place in every book, and a little space to plan your next read.")}</DialogDescription></header>
  <div className="reading-dashboard-body">
   <div className="reading-profile"><div className="reading-profile-avatar"><UserRound size={23}/></div><div><strong>{library.user.name}</strong><span>{t("Employee ID · {id}",{id:library.user.employeeId})}</span></div><span className="reading-profile-private"><ShieldCheck size={16}/> {t("Personal reading record")}</span></div>
   <div className="dashboard-views" role="group" aria-label={t("My progress sections")}><button type="button" aria-pressed={view==="books"} onClick={()=>setView("books")}>{t("Books")}</button><button type="button" aria-pressed={view==="lists"} onClick={()=>setView("lists")}>{t("Lists")}<span>{library.lists.length}</span></button><button type="button" aria-pressed={view==="stats"} onClick={()=>setView("stats")}>{t("Stats")}</button></div>
   {yearReview!==null&&<YearReview library={library} year={yearReview} onClose={()=>setYearReview(null)}/>}
   {view==="stats"?<StatsView library={library} onYearReview={setYearReview}/>:view==="lists"?<MyLists library={library} books={library.books} onPick={openBook} onShare={list=>setSharing({title:list.title,url:shareUrl({list:list.id})})}/>:<>
   <div className="reading-dashboard-stats" aria-label={t("Your reading summary")}><div><BookOpen size={20}/><strong>{counts.started}</strong><span>{t("Books started")}</span></div><div><CheckCircle2 size={20}/><strong>{counts.completed}</strong><span>{t("Marked completed")}</span></div><div><BookmarkPlus size={20}/><strong>{counts.later}</strong><span>{t("Read later")}</span></div><div><Heart size={20}/><strong>{counts.favorites}</strong><span>{t("Favorites")}</span></div></div>
   <ReadingActivity records={library.records}/>
   {!!counts.goals&&<div className="reading-goal-overview"><CalendarDays size={20}/><div><strong>{t("Your personal reading targets")}</strong><p>{t("{upcoming} upcoming or today · {overdue} past target",{upcoming:counts.upcoming,overdue:counts.overdue})}{counts.overdue?" — "+t("adjust these whenever you need"):""}</p></div><button type="button" className="toolbar-button" onClick={()=>{showShelf("goals");setSort("goal");}}>{t("View targets")}</button></div>}
   <div className={"reading-save-status "+(warning?"has-pending":"")} role="status"><StatusIcon size={21} className={library.syncing?"reader-spinner":""}/><div><strong>{status}</strong><p>{statusDetail}</p>{library.message&&<p>{library.message}</p>}</div>{!!library.pendingCount&&!hasConflicts&&<button type="button" className="toolbar-button" disabled={library.syncing} onClick={()=>void library.flush()}>{t("Sync now")}</button>}</div>
   <div className="reading-history-tools"><div className="reading-history-filters" role="group" aria-label={t("Filter reading history")}>{([{value:"all",label:t("All my books"),count:entries.length},{value:"reading",label:t("In progress"),count:counts.reading},{value:"later",label:t("Read later"),count:counts.later},{value:"completed",label:t("Completed"),count:counts.completed},{value:"goals",label:t("With targets"),count:counts.goals},{value:"overdue",label:t("Past target"),count:counts.overdue}] as const).map(item=><button type="button" key={item.value} aria-pressed={shelf===item.value} onClick={()=>showShelf(item.value)}>{item.label}<span>{item.count}</span></button>)}</div><label className="reading-history-sort"><span>{t("Sort by")}</span><select aria-label={t("Sort reading history")} value={sort} onChange={event=>{setSort(event.target.value as Sort);setVisible(24);}}><option value="recent">{t("Last read")}</option><option value="progress">{t("Progress")}</option><option value="goal">{t("Target date")}</option><option value="title">{t("Title A–Z")}</option></select></label></div>
   <p className="reading-history-result" role="status">{filtered.length} {filtered.length===1?"book":"books"} {shelfLabels[shelf]}</p>
   <div className="reading-history-list">{filtered.slice(0,visible).map(entry=>{
    const {id,book,record}=entry,available=!!book&&availableIds.has(id);
    return <article className="reading-history-book" key={id}>
     <div className={"reading-history-book-icon "+(record.completed?"is-completed":"")} aria-hidden="true">{record.completed?<CheckCircle2 size={27}/>:<BookOpen size={27}/>}</div>
     <div className="reading-history-book-copy"><div className="reading-history-tags">{book&&<span>{book.format.toUpperCase()}</span>}{record.readLater&&<span className="reading-history-later">{t("Read later")}</span>}{record.completed&&<span className="reading-history-completed">{t("Marked completed")}</span>}{!available&&<span className="reading-history-unavailable">{book?.active===false?t("Archived"):t("Unavailable")}</span>}</div><h3>{book?.title||t("Unavailable book")}</h3><p>{book?.author||t("The saved reading record is retained for your account.")}</p><small className="reading-history-last-read">{record.lastReadAt?t("Last read")+" · ":""}{lastReadLabel(record.lastReadAt,translator)}</small>{!!record.bookmarks?.length&&<small>{record.bookmarks.length} saved {record.bookmarks.length===1?"bookmark":"bookmarks"}</small>}{!!record.highlights?.length&&<small>{tn(record.highlights.length,"{count} highlight","{count} highlights")}</small>}</div>
     <ProgressDetail entry={entry}/>
     <div className="reading-history-book-actions">{available&&book?<><button type="button" className="primary-button" onClick={()=>openBook(book)}>{record.started?t("Resume reading"):t("Open book")}<ArrowUpRight size={17}/></button><div className="reading-history-secondary-actions"><button type="button" className="reading-history-favorite" aria-label={record.favorite?t("Remove from favorites: {title}",{title:book.title}):t("Add to favorites: {title}",{title:book.title})} aria-pressed={record.favorite} onClick={()=>changeRecord(id,{favorite:!record.favorite})}><Heart size={19} fill={record.favorite?"currentColor":"none"}/></button><button type="button" className="reading-history-complete-button" aria-label={`${record.completed?t("Mark in progress"):t("Mark completed")}: ${book.title}`} onClick={()=>changeRecord(id,{completed:!record.completed,started:true,completedAt:record.completed?undefined:new Date().toISOString()})}><CheckCircle2 size={16}/>{record.completed?t("Mark in progress"):t("Mark completed")}</button></div></>:<p>{t("This book is currently unavailable. Your progress is kept.")}</p>}{book&&<button type="button" className="reading-later-button" aria-label={record.readLater?t("Remove from read later: {title}",{title:book.title}):t("Save to read later: {title}",{title:book.title})} aria-pressed={!!record.readLater} onClick={()=>changeRecord(id,{readLater:!record.readLater})}><BookmarkPlus size={17}/>{record.readLater?t("Saved for later"):t("Read later")}</button>}</div>
     <ReadingPlan entry={entry} today={today} onChange={change=>changeRecord(id,change)}/>
    </article>;
   })}</div>
   {!filtered.length&&<div className="reading-history-empty"><BookOpen size={35}/><h3>{emptyTitles[shelf]}</h3><p>{emptyDescriptions[shelf]}</p><button type="button" className="toolbar-button" onClick={onClose}>{t("Back to the library")}</button></div>}
   {filtered.length>visible&&<div className="reading-history-more"><button type="button" className="toolbar-button" onClick={()=>setVisible(value=>value+24)}>Show more ({filtered.length-visible} remaining)</button></div>}
   </>}
  </div>
  {sharing&&<ShareDialog title={sharing.title} url={sharing.url} onClose={()=>setSharing(null)}/>}
  <footer className="reading-dashboard-footer"><span/><button type="button" className="toolbar-button" onClick={onClose}>{t("Back to reading")}</button></footer>
 </DialogContent></Dialog>;
}
