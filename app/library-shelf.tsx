"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Sparkles,BookOpen,BookmarkPlus,BookmarkCheck,Search,Heart,ArrowUpRight,Library,CheckCircle2,Clock3,Download,LoaderCircle,Grid2X2,List,X,Flame,Megaphone,ChevronLeft,ChevronRight,Lightbulb,History as HistoryIcon,Shuffle,SlidersHorizontal} from "lucide-react";
import type {BookEntry} from "@/lib/catalog";
import {getReadingProgress,formatProgress} from "@/lib/reading-progress.mjs";
import {summarizeActivity,localDate} from "@/lib/reading-activity.mjs";
import {activeAnnouncements,collectionDescription,orderCollections} from "@/lib/library-content.mjs";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {LendingDialog,LoanNotices,lendingLine} from "./lending-dialog";
import {BookDetails,RatingLine} from "./book-details";
import {SuggestDialog,SuggestionNotices} from "./suggest-dialog";
import {GoalChip} from "./reading-goal";
import {YearReview} from "./year-review";
import {reviewYear} from "@/lib/reading-stats.mjs";
import {api} from "@/lib/employee-library";
import {msg} from "@/lib/i18n.mjs";
import {ShareDialog,shareUrl} from "./share-dialog";
import {BookRow,DiscoverRows} from "./discover-rows";
import {ListView,PathRow} from "./book-lists";
import type {BookList} from "@/lib/lists.mjs";
import {surprise} from "@/lib/discovery.mjs";
import {useT,type Translator} from "./i18n";

export type ShelfRequest={book?:string;list?:string;at:number};
type Props={library:EmployeeLibrary;books:BookEntry[];request?:ShelfRequest|null;onOpen:(book:BookEntry)=>void;onManage:()=>void;onProgress:()=>void;onImport:()=>void};
type PastLoan={id:string;bookId:string;title:string;author:string;available:boolean;status:"returned"|"expired"|"cancelled";createdAt:string;startedAt?:string;endedAt?:string};
const pastStatus=(loan:PastLoan,{t,date}:Translator)=>{const day=loan.endedAt?date(loan.endedAt):"";return loan.status==="returned"?t("Returned {date}",{date:day}):loan.status==="expired"?t("Not collected · {date}",{date:day}):t("Cancelled {date}",{date:day});};
type Shelf="all"|"reading"|"loans"|"later"|"saved"|"completed";
const shelves:{value:Shelf;label:string}[]=[{value:"all",label:msg("All books")},{value:"reading",label:msg("In progress")},{value:"loans",label:msg("My loans")},{value:"later",label:msg("Read later")},{value:"saved",label:msg("Favorites")},{value:"completed",label:msg("Completed")}];
const progressLabel=(record:EmployeeLibrary["records"][string]|undefined,book:BookEntry,t:Translator["t"])=>{const info=getReadingProgress(record,book.format,book.pages),percent=t(formatProgress(info.percent));return book.format==="pdf"&&info.tracked?t("{percent} of pages opened",{percent}):t("{percent} reading position",{percent});};
// Each collection keeps one colour on drawn covers, matching the designed cover images.
const tones:Record<string,number>={"Manufacturing & management":0,"Continuous improvement":0,"Business & economics":1,"Inventors & engineers":2,"Engineering & technology":2,"Machines & engines":3,"Character & habits":4,"Short stories & poetry":4,"Japanese culture":5,"Japanese-language books":5,"Science fiction & fantasy":5,"Leadership & strategy":6,"Adventure & mystery":6,"Looms & weaving":7,"Indian classics":7,"Science & mathematics":8,"Writing & communication":8,"Philosophy":9,"Classic novels":3};
const coverTone=(category?:string)=>{const name=category||"General";if(name in tones)return tones[name];let hash=0;for(const letter of name)hash=(hash*31+letter.charCodeAt(0))>>>0;return hash%10;};
const progressWidth=(percent:number)=>`${Math.max(0,Math.min(100,percent))}%`;
// Dismissed announcements are remembered per employee on this device.
const dismissedKey=(id:string)=>"toyota-library-dismissed:"+id;
const readDismissed=(id?:string)=>{if(!id||typeof window==="undefined")return [] as string[];try{const value=JSON.parse(localStorage.getItem(dismissedKey(id))||"[]");return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}catch{return [];}};

/** Collection shortcuts in one row that scrolls sideways, with arrows for mouse users when there are more. */
function CollectionRow({names,counts,onPick}:{names:string[];counts:Map<string,number>;onPick:(name:string)=>void}){
 const {t}=useT();
 const row=useRef<HTMLDivElement>(null),[edges,setEdges]=useState({start:true,end:true});
 const measure=useCallback(()=>{const element=row.current;if(!element)return;const start=element.scrollLeft<=4,end=element.scrollLeft+element.clientWidth>=element.scrollWidth-4;setEdges(old=>old.start===start&&old.end===end?old:{start,end});},[]);
 useEffect(()=>{const element=row.current;if(!element)return;measure();if(typeof ResizeObserver==="undefined")return;const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();},[measure,names.length]);
 const move=(direction:number)=>{const element=row.current;if(!element)return;const still=typeof window!=="undefined"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;element.scrollBy({left:direction*element.clientWidth*0.8,behavior:still?"auto":"smooth"});};
 return <nav className={"collection-row"+(edges.start?"":" can-go-back")+(edges.end?"":" can-go-on")} aria-label={t("Browse collections")}>
  <button className="collection-scroll is-back" tabIndex={-1} aria-hidden="true" hidden={edges.start} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
  <div className="collection-chips" ref={row} onScroll={measure}>{names.map(name=><button key={name} onClick={()=>onPick(name)}>{t(name)}<span>{counts.get(name)||0}</span></button>)}</div>
  <button className="collection-scroll is-on" tabIndex={-1} aria-hidden="true" hidden={edges.end} onClick={()=>move(1)}><ChevronRight size={18}/></button>
 </nav>;
}

export default function LibraryShelf({library,books,request,onOpen,onManage,onProgress,onImport}:Props){
 const [query,setQuery]=useState(""),[category,setCategory]=useState(""),[tab,setTab]=useState<Shelf>("all"),[sort,setSort]=useState("recent"),[list,setList]=useState(false),[download,setDownload]=useState(""),[notice,setNotice]=useState("");
 const [visible,setVisible]=useState(24),[availableOnly,setAvailableOnly]=useState(false),[brokenCovers,setBrokenCovers]=useState<string[]>([]);
 const translator=useT(),{t,tn,locale}=translator;
 // More filters, as Calibre-Web and Kavita offer: language, format, highly rated, not started and tag.
 const [moreOpen,setMoreOpen]=useState(false),[language,setLanguage]=useState(""),[format,setFormat]=useState<""|"ebook"|"print">(""),[highlyRated,setHighlyRated]=useState(false),[notStarted,setNotStarted]=useState(false),[tag,setTag]=useState("");
 const extraFilters=(language?1:0)+(format?1:0)+(highlyRated?1:0)+(notStarted?1:0)+(tag?1:0);
 const content=library.content,userId=library.user?.id,[dismissed,setDismissed]=useState<string[]>(()=>readDismissed(userId));
 const announcements=activeAnnouncements(content,localDate()).filter(item=>!dismissed.includes(item.id));
 function dismiss(id:string){const next=[...dismissed,id].slice(-50);setDismissed(next);if(userId)try{localStorage.setItem(dismissedKey(userId),JSON.stringify(next));}catch{}}
 // A cover that cannot load (offline, or removed) falls back to the designed placeholder.
 const coverOf=(book:BookEntry)=>book.cover&&!brokenCovers.includes(book.id)?book.cover:"";
 const coverFailed=(id:string)=>setBrokenCovers(list=>list.includes(id)?list:[...list,id]);
 const search=query.trim(),needle=search.toLocaleLowerCase(),hasFilters=!!search||category!==""||tab!=="all"||availableOnly||extraFilters>0;
 // "Your year in books" is offered on the home shelf from 1 December to 31 January.
 const season=library.user?reviewYear(localDate()):null,[yearOpen,setYearOpen]=useState(false);
 const streak=useMemo(()=>library.user?summarizeActivity(Object.values(library.records)).streak:0,[library.user,library.records]);
 const categories=useMemo(()=>orderCollections(new Set(books.map(b=>b.category||"General")),content),[books,content]);
 const byId=useMemo(()=>new Map(books.map(book=>[book.id,book])),[books]);
 const picks=(content?.picks.bookIds||[]).map(id=>byId.get(id)).filter((book):book is BookEntry=>!!book);
 const collectionCounts=useMemo(()=>books.reduce((map,book)=>map.set(book.category||"General",(map.get(book.category||"General")||0)+1),new Map<string,number>()),[books]);
 const home=tab==="all"&&!search&&category===""&&!extraFilters&&!availableOnly;
 const bookLanguages=useMemo(()=>[...new Set(books.filter(book=>!book.personal).map(book=>book.language))].sort(),[books]);
 const bookTags=useMemo(()=>[...new Set(books.flatMap(book=>book.tags||[]))].sort((a,b)=>a.localeCompare(b)),[books]);
 const languageName=useCallback((code:string)=>{try{return new Intl.DisplayNames([locale],{type:"language"}).of(code)||code;}catch{return code;}},[locale]);
 const waiting=!books.length&&library.catalogLoading,unavailable=!books.length&&!library.catalogLoading&&!!library.catalogError;
 const note=category?collectionDescription(category,content):"";
 const [lendingBook,setLendingBook]=useState<BookEntry|null>(null),[details,setDetails]=useState<BookEntry|null>(null),[suggesting,setSuggesting]=useState<string|null>(null);
 const [history,setHistory]=useState<PastLoan[]|null>(null),[historyError,setHistoryError]=useState(false);
 const lendable=useMemo(()=>books.some(book=>!!book.lending),[books]);
 const [sharing,setSharing]=useState<{title:string;url:string}|null>(null),[openList,setOpenList]=useState<{id:string;initial?:BookList}|null>(null);
 const shareList=(list:BookList)=>setSharing({title:list.title,url:shareUrl({list:list.id})});
 // A shared link (?book=…) opens that book's page once the books have loaded, and the address follows the open page,
 // so it can be copied. The link is read after a tick so a remount in development reads it again.
 const linkRead=useRef(false);
 useEffect(()=>{if(linkRead.current||!books.length)return;const timer=setTimeout(()=>{linkRead.current=true;const url=new URL(window.location.href),id=url.searchParams.get("book"),listId=url.searchParams.get("list");if(listId&&/^[\w-]{1,80}$/.test(listId))setOpenList({id:listId});if(!id)return;const book=byId.get(id);if(book){setDetails(book);return;}setNotice(msg("That book isn’t in the library any more, or you need to sign in to open it."));url.searchParams.delete("book");window.history.replaceState(window.history.state,"",url);},0);return()=>clearTimeout(timer);},[books.length,byId]);
 useEffect(()=>{if(!linkRead.current)return;const url=new URL(window.location.href);if(details)url.searchParams.set("book",details.id);else url.searchParams.delete("book");if(openList)url.searchParams.set("list",openList.id);else url.searchParams.delete("list");window.history.replaceState(window.history.state,"",url);},[details,openList]);
 // A notice opens a book's page or a list.
 useEffect(()=>{if(!request)return;const timer=setTimeout(()=>{if(request.book){const book=byId.get(request.book);if(book){setOpenList(null);setDetails(book);}}else if(request.list){setDetails(null);setOpenList({id:request.list});}},0);return()=>clearTimeout(timer);},[request,byId]);
 // Borrowing history is loaded the first time the employee opens My loans.
 useEffect(()=>{if(tab!=="loans"||!library.user||history)return;let cancelled=false;api<{history:PastLoan[]}>("/api/loans/history").then(result=>{if(!cancelled)setHistory(result.history);}).catch(()=>{if(!cancelled)setHistoryError(true);});return()=>{cancelled=true;};},[tab,library.user,history]);
 const renderCover=(book:BookEntry,size:"large"|"small")=>coverOf(book)?<img src={coverOf(book)} alt="" loading="lazy" decoding="async" onError={()=>coverFailed(book.id)}/>:<span className={`details-placeholder is-${size} cover-tone-${coverTone(book.category)}`}><strong>{book.title}</strong></span>;
 const loanByBook=useMemo(()=>new Map(library.loans.map(loan=>[loan.bookId,loan])),[library.loans]);
 // Lendable books open the lending dialog, unless the employee has the e-book on loan already.
 const openEntry=(entry:BookEntry)=>{if(entry.lending&&(entry.format==="print"||loanByBook.get(entry.id)?.status!=="active"))setLendingBook(entry);else onOpen(entry);};
 const counts=useMemo(()=>books.reduce((result,book)=>{
  const record=library.records[book.id];
  if(record?.started&&!record.completed)result.reading++;
  if(record?.favorite)result.saved++;
  if(record?.readLater)result.later++;
  if(record?.completed)result.completed++;
  return result;
 },{all:books.length,reading:0,loans:library.loans.length,later:0,saved:0,completed:0}),[books,library.records,library.loans]);
 const filtered=useMemo(()=>books.filter(book=>{
  const record=library.records[book.id];
  return (!needle||[book.title,book.author,book.description,book.category,book.series,...(book.tags||[])].some(v=>v?.toLocaleLowerCase().includes(needle)))&&(category===""||(book.category||"General")===category)&&(!availableOnly||!book.lending||book.lending.available>0||loanByBook.has(book.id))
   &&(!language||book.language===language)&&(!format||(format==="print")===(book.format==="print"))&&(!highlyRated||(book.rating?.count||0)>0&&(book.rating?.average||0)>=4)&&(!notStarted||!record?.started)&&(!tag||!!book.tags?.includes(tag))&&(tab==="all"||tab==="loans"&&loanByBook.has(book.id)||tab==="later"&&record?.readLater||tab==="saved"&&record?.favorite||tab==="reading"&&record?.started&&!record.completed||tab==="completed"&&record?.completed);
 }).sort((a,b)=>{
  if(sort==="title")return a.title.localeCompare(b.title);
  if(sort==="rating")return (b.rating?.average||0)-(a.rating?.average||0)||(b.rating?.count||0)-(a.rating?.count||0)||a.title.localeCompare(b.title);
  if(sort==="progress")return getReadingProgress(library.records[b.id],b.format,b.pages).percent-getReadingProgress(library.records[a.id],a.format,a.pages).percent||a.title.localeCompare(b.title);
  if(sort==="last-read"){
   const difference=(library.records[b.id]?.lastReadAt||"").localeCompare(library.records[a.id]?.lastReadAt||"");
   if(difference)return difference;
  }
  return (b.addedAt||"").localeCompare(a.addedAt||"")||a.title.localeCompare(b.title);
 }),[books,library.records,needle,category,tab,sort,loanByBook,availableOnly,language,format,highlyRated,notStarted,tag]);
 const continuing=books.filter(b=>library.records[b.id]?.started&&!library.records[b.id].completed).sort((a,b)=>(library.records[b.id].lastReadAt||"").localeCompare(library.records[a.id].lastReadAt||""));
 const activeShelf=t(shelves.find(shelf=>shelf.value===tab)?.label||"All books");
 const emptyTitle=search||category!==""||extraFilters?"No books match these filters.":!books.length?"The library is waiting for its first books.":tab==="loans"?"Nothing on loan yet.":tab==="later"?"Your next reading list starts here.":tab==="saved"?"No favorites yet.":tab==="reading"?"Your next chapter is waiting.":tab==="completed"?"Every finished book is a step forward.":"No books are available yet.";
 const emptyDescription=search||category!==""||extraFilters?"Clear the filters or try another title, author or collection.":!books.length?library.user?.role==="admin"?"Add PDF or EPUB books from Manage library to start the collection.":"Ask your library administrator to add books to the collection.":tab==="loans"?"Some books have a limited number of copies. Borrow one, or join its waiting list, and it appears here.":tab==="later"?"Tap Read later on any book to save it here. It stays separate from your favorites.":tab==="saved"?"Tap the heart on any book to add it to this shelf.":tab==="completed"?"The books you finish will appear on this shelf.":"Explore all books and open one to start reading.";
 function changeRecord(id:string,change:Partial<EmployeeLibrary["records"][string]>){library.update(id,change);void library.flush();}
 function clearFilters(){setQuery("");setCategory("");setTab("all");setAvailableOnly(false);setLanguage("");setFormat("");setHighlyRated(false);setNotStarted(false);setTag("");setVisible(24);}
 // Surprise me, as Calibre-Web's Discover: a book from the current filters the employee hasn't started.
 function surpriseMe(){const book=surprise(filtered.filter(item=>!item.personal),library.records);if(book)setDetails(book);}
 function filterByTag(name:string){setDetails(null);setTag(name);setTab("all");setVisible(24);requestAnimationFrame(()=>document.getElementById("catalog-title")?.scrollIntoView({block:"start"}));}
 const rowCover=(book:BookEntry)=>coverOf(book)?<img src={coverOf(book)} alt="" loading="lazy" decoding="async" onError={()=>coverFailed(book.id)}/>:<span className={"staff-pick-placeholder cover-tone-"+coverTone(book.category)}><strong>{book.title}</strong></span>;
 // A search across the whole catalogue that finds nothing is reported, without saying who searched, so the library knows what to buy.
 const reportSearchMiss=library.reportSearchMiss,missedSearch=!!library.user&&books.length>0&&search.length>=2&&!filtered.length&&tab==="all"&&category===""&&!availableOnly&&!extraFilters;
 useEffect(()=>{if(!missedSearch)return;const timer=setTimeout(()=>reportSearchMiss(search),1500);return()=>clearTimeout(timer);},[missedSearch,search,reportSearchMiss]);
 async function saveOffline(book:BookEntry){setDownload(book.id);setNotice("");try{await library.download(book);setNotice(t("“{title}” is saved on this device for offline reading while signed in.",{title:book.title}));}catch(error){setNotice(error instanceof Error?error.message:"Could not save this book offline.");}finally{setDownload("");}}
 return <main className="employee-library"><div className="shelf-heading"><h1>{library.user?t("Hello, {name}.",{name:library.user.name.split(" ")[0]}):t("Welcome to the library.")}</h1><div className="shelf-heading-chips">{library.user&&streak>0&&<span className="shelf-streak-chip"><Flame size={16}/>{tn(streak,"{count}-day streak","{count}-day streak")}</span>}{library.user&&<GoalChip library={library}/>}{season&&<button type="button" className="shelf-year-chip" onClick={()=>setYearOpen(true)}><Sparkles size={16} aria-hidden="true"/>{t("Your {year} in books",{year:String(season)})}</button>}</div></div>{yearOpen&&season&&<YearReview library={library} year={season} onClose={()=>setYearOpen(false)}/>}
  {content?.welcome&&<p className="shelf-welcome">{content.welcome}</p>}
  {library.user&&<LoanNotices library={library} books={books} onOpen={onOpen}/>}
  {library.user&&<SuggestionNotices library={library} books={books} onOpenBook={setDetails} onShowAll={()=>setSuggesting("")}/>}
  {announcements.length>0&&<section className="shelf-announcements" aria-label={t("Announcements")}>{announcements.map(item=>{const linked=item.bookId?byId.get(item.bookId):undefined;return <div key={item.id} className={"shelf-announcement"+(item.tone==="important"?" is-important":"")}><Megaphone size={19} aria-hidden="true"/><div className="shelf-announcement-text"><strong>{item.title}</strong>{item.message&&<p>{item.message}</p>}{linked&&<button className="link-button" onClick={()=>openEntry(linked)}>{t("Read “{title}”",{title:linked.title})}</button>}</div><button className="icon-button" aria-label={t("Dismiss announcement: {title}",{title:item.title})} onClick={()=>dismiss(item.id)}><X size={17}/></button></div>;})}</section>}
  {!!Object.keys(library.conflicts).length&&<div className="conflict-panel" role="alert"><strong>{t("There’s a newer reading record on another device.")}</strong><p>{t("Choose a copy for each book. Your notes and bookmarks are included.")}</p>{Object.entries(library.conflicts).map(([id,cloud])=><div key={id}><span>{books.find(b=>b.id===id)?.title||t("Archived book")}<small>{t("Server: {server} · This device: {device}",{server:progressLabel(cloud,books.find(book=>book.id===id)||{id,title:t("Archived book"),author:"",format:"pdf",language:"en"},t),device:progressLabel(library.records[id],books.find(book=>book.id===id)||{id,title:t("Archived book"),author:"",format:"pdf",language:"en"},t)})}</small></span><button className="toolbar-button" onClick={()=>library.resolveConflict(id,false)}>{t("Use server copy")}</button><button className="toolbar-button" onClick={()=>library.resolveConflict(id,true)}>{t("Keep this device’s copy")}</button></div>)}</div>}
  {continuing.length>0&&tab==="all"&&!search&&category===""&&<section className={"continue-strip"+(coverOf(continuing[0])?" has-cover":"")}>{coverOf(continuing[0])&&<img className="continue-cover" src={coverOf(continuing[0])} alt="" onError={()=>coverFailed(continuing[0].id)}/>}<div className="continue-copy"><span className="shelf-kicker">{t("Pick up where you left off")}</span><h2>{continuing[0].title}</h2><p>{continuing[0].author}</p><div className="book-progress"><span style={{width:progressWidth(getReadingProgress(library.records[continuing[0].id],continuing[0].format,continuing[0].pages).percent)}}/></div><small>{t("{percent} read",{percent:t(formatProgress(getReadingProgress(library.records[continuing[0].id],continuing[0].format,continuing[0].pages).percent))})}{continuing[0].format==="pdf"?" · "+t("page {page}",{page:library.records[continuing[0].id].page}):""}</small></div><button className="primary-button" onClick={()=>openEntry(continuing[0])}>{t("Continue reading")}<ArrowUpRight size={18}/></button></section>}
  {home&&<BookRow id="staff-picks" title={content?.picks.title||t("Staff picks")} books={picks} cover={rowCover} onPick={openEntry}/>}
  {home&&library.user&&<PathRow library={library} books={books} onOpen={path=>setOpenList({id:path.id,initial:path})}/>}
  {home&&<DiscoverRows library={library} books={books} byId={byId} cover={rowCover} onPick={setDetails} skip={continuing[0]?.id}/>}
  {home&&categories.length>1&&<CollectionRow names={categories} counts={collectionCounts} onPick={name=>{setCategory(name);setVisible(24);}}/>}
  <section aria-label={t("Book catalog")}><div className="catalog-heading"><h2 id="catalog-title">{t("Books")}</h2><div className="catalog-heading-actions"><button className="toolbar-button" disabled={!filtered.some(item=>!item.personal)} onClick={surpriseMe}><Shuffle size={18}/> {t("Surprise me")}</button>{library.user&&<button className="toolbar-button" onClick={onProgress}><Clock3 size={18}/> {t("My progress")}</button>}{library.user?.role==="admin"&&<button className="toolbar-button" onClick={onManage}><Library size={18}/> {t("Manage library")}</button>}</div></div>
   <div className="catalog-filters"><div className="catalog-search"><Search size={19}/><input aria-label={t("Search books by title, author or topic")} placeholder={t("Search titles, authors, topics…")} value={query} onChange={e=>{setQuery(e.target.value);setVisible(24);}}/>{query&&<button className="clear-search" aria-label={t("Clear search")} type="button" onClick={()=>{setQuery("");setVisible(24);}}><X size={17}/></button>}</div><select aria-label={t("Filter by collection")} value={category} onChange={e=>{setCategory(e.target.value);setVisible(24);}}><option value="">{t("All collections")}</option>{categories.map(c=><option key={c} value={c}>{t(c)}</option>)}</select><select aria-label={t("Sort books")} value={sort} onChange={e=>{setSort(e.target.value);setVisible(24);}}><option value="recent">{t("Recently added")}</option>{library.user&&<option value="last-read">{t("Last read")}</option>}<option value="title">{t("Title A–Z")}</option><option value="rating">{t("Top rated")}</option><option value="progress">{t("Reading progress")}</option></select>{lendable&&<button className={"toolbar-button available-toggle"+(availableOnly?" is-on":"")} aria-pressed={availableOnly} onClick={()=>{setAvailableOnly(value=>!value);setVisible(24);}}>{t("Available now")}</button>}<button className="toolbar-button" aria-expanded={moreOpen} aria-controls="more-filters" onClick={()=>setMoreOpen(open=>!open)}><SlidersHorizontal size={17}/> {t("More filters")}{extraFilters>0&&<span className="filter-count">{extraFilters}</span>}</button><div className="catalog-view-toggle" role="group" aria-label={t("Book layout")}><button className="icon-button" aria-label={t("Grid view")} aria-pressed={!list} title={t("Grid view")} onClick={()=>setList(false)}><Grid2X2 size={19}/></button><button className="icon-button" aria-label={t("List view")} aria-pressed={list} title={t("List view")} onClick={()=>setList(true)}><List size={19}/></button></div></div>
   {moreOpen&&<div className="more-filters" id="more-filters" role="group" aria-label={t("More filters")}>
    {bookLanguages.length>1&&<label>{t("Language")}<select value={language} onChange={event=>{setLanguage(event.target.value);setVisible(24);}}><option value="">{t("Any language")}</option>{bookLanguages.map(code=><option key={code} value={code}>{languageName(code)}</option>)}</select></label>}
    <label>{t("Format")}<select value={format} onChange={event=>{setFormat(event.target.value as ""|"ebook"|"print");setVisible(24);}}><option value="">{t("Any format")}</option><option value="ebook">{t("E-books and PDFs")}</option><option value="print">{t("Printed books")}</option></select></label>
    {bookTags.length>0&&<label>{t("Tag")}<select value={tag} onChange={event=>{setTag(event.target.value);setVisible(24);}}><option value="">{t("Any tag")}</option>{bookTags.map(name=><option key={name}>{name}</option>)}</select></label>}
    <label className="checkbox-label"><input type="checkbox" checked={highlyRated} onChange={event=>{setHighlyRated(event.target.checked);setVisible(24);}}/> {t("Rated 4 stars or more")}</label>
    {library.user&&<label className="checkbox-label"><input type="checkbox" checked={notStarted} onChange={event=>{setNotStarted(event.target.checked);setVisible(24);}}/> {t("Not started")}</label>}
   </div>}
   {library.user&&<div className="shelf-tabs" role="group" aria-label={t("Your reading shelves")}>{shelves.map(({value,label})=><button key={value} aria-pressed={tab===value} onClick={()=>{setTab(value);setVisible(24);}}>{t(label)}{counts[value]>0&&<span className="shelf-tab-count">{counts[value]}</span>}</button>)}</div>}
   {hasFilters&&<div className="catalog-filter-summary"><span role="status">{tn(filtered.length,"{count} book","{count} books")}</span>{tab!=="all"&&<span className="catalog-filter-chip">{t("Shelf: {name}",{name:activeShelf})}</span>}{search&&<span className="catalog-filter-chip">{t("Search: “{text}”",{text:search})}</span>}{category!==""&&<span className="catalog-filter-chip">{t("Collection: {name}",{name:t(category)})}</span>}{availableOnly&&<span className="catalog-filter-chip">{t("Available now")}</span>}{language&&<span className="catalog-filter-chip">{t("Language: {name}",{name:languageName(language)})}</span>}{format&&<span className="catalog-filter-chip">{format==="print"?t("Printed books"):t("E-books and PDFs")}</span>}{tag&&<span className="catalog-filter-chip">{t("Tag: {name}",{name:tag})}</span>}{highlyRated&&<span className="catalog-filter-chip">{t("Rated 4 stars or more")}</span>}{notStarted&&<span className="catalog-filter-chip">{t("Not started")}</span>}{hasFilters&&<button className="toolbar-button" onClick={clearFilters}><X size={16}/> {t("Clear filters")}</button>}</div>}
   {note&&<p className="collection-note">{note}</p>}
   {notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
   {waiting&&<div className={"catalog-grid catalog-skeleton "+(list?"catalog-list":"")} role="status"><span className="sr-only">{t("Loading the books…")}</span>{Array.from({length:8},(_,index)=><div key={index} className="catalog-book" aria-hidden="true"><span className="skeleton-cover"/><div className="catalog-book-body"><span className="skeleton-line"/><span className="skeleton-line is-short"/></div></div>)}</div>}
   {unavailable&&<div className="library-empty" role="alert"><BookOpen size={36}/><h3>{t("The book list didn’t load.")}</h3><p>{t(library.catalogError)}</p><button className="toolbar-button" onClick={()=>void library.startGuest()}>{t("Try again")}</button></div>}
   <div className={"catalog-grid "+(list?"catalog-list":"")}>{filtered.slice(0,visible).map(entry=>{const record=library.records[entry.id];const progress=getReadingProgress(record,entry.format,entry.pages).percent;return <article key={entry.id} className="catalog-book"><button className={"catalog-cover cover-tone-"+coverTone(entry.category)} aria-label={t("Open {title}",{title:entry.title})} onClick={()=>openEntry(entry)}>{coverOf(entry)?<img src={coverOf(entry)} alt="" loading="lazy" decoding="async" onError={()=>coverFailed(entry.id)}/>:<><span className="cover-kicker" aria-hidden="true">{t(entry.category||"General")}</span><strong>{entry.title}</strong><span className="cover-rule" aria-hidden="true"/><small>{entry.author}</small></>}</button><div className="catalog-book-body"><h3><button className="title-button" aria-haspopup="dialog" onClick={()=>setDetails(entry)}>{entry.title}</button></h3><p className="catalog-author">{entry.author}</p><RatingLine book={entry}/>{entry.lending&&<p className={"card-lending"+(loanByBook.get(entry.id)?" is-mine":"")}>{lendingLine(entry,loanByBook.get(entry.id),translator)}</p>}{list&&entry.description&&<p className="catalog-description">{entry.description}</p>}{record?.completed?<p className="card-done"><CheckCircle2 size={14}/> {t("Completed")}</p>:record?.started?<div className="card-progress"><div className="book-progress"><span style={{width:progressWidth(progress)}}/></div><small>{t(formatProgress(progress))}</small></div>:null}{library.user&&!entry.personal&&<div className="card-icons"><button className={"favorite-button "+(record?.favorite?"is-favorite":"")} aria-label={record?.favorite?t("Remove from favorites: {title}",{title:entry.title}):t("Add to favorites: {title}",{title:entry.title})} title={record?.favorite?t("Favorite"):t("Add to favorites")} aria-pressed={!!record?.favorite} onClick={()=>changeRecord(entry.id,{favorite:!record?.favorite})}><Heart size={17} fill={record?.favorite?"currentColor":"none"}/></button><button className={"read-later-icon "+(record?.readLater?"is-saved":"")} aria-label={record?.readLater?t("Remove from read later: {title}",{title:entry.title}):t("Save to read later: {title}",{title:entry.title})} title={record?.readLater?t("Saved for later"):t("Read later")} aria-pressed={!!record?.readLater} onClick={()=>changeRecord(entry.id,{readLater:!record?.readLater})}>{record?.readLater?<BookmarkCheck size={17}/>:<BookmarkPlus size={17}/>}</button>{!entry.lending&&<button disabled={!!download} aria-label={t("Save offline: {title}",{title:entry.title})} title={t("Save on this device")} onClick={()=>void saveOffline(entry)}>{download===entry.id?<LoaderCircle size={17} className="reader-spinner"/>:<Download size={17}/>}</button>}</div>}</div></article>;})}</div>
   {filtered.length>visible&&<div className="catalog-more"><button className="toolbar-button" onClick={()=>setVisible(count=>count+24)}>{t("Show more ({count})",{count:filtered.length-visible})}</button></div>}
   {!filtered.length&&!waiting&&!unavailable&&<div className="library-empty"><BookOpen size={36}/><h3>{t(emptyTitle)}</h3><p>{t(emptyDescription)}</p>{books.length>0?<button className="toolbar-button" onClick={clearFilters}>{t("Explore all books")}</button>:library.user?.role==="admin"&&<button className="toolbar-button" onClick={onManage}>{t("Manage library")}</button>}{library.user&&search&&<button className="toolbar-button" onClick={()=>setSuggesting(search)}><Lightbulb size={16}/> {t("Suggest “{title}” to the library",{title:search})}</button>}</div>}
   {tab==="loans"&&library.user&&<section className="loan-history" aria-labelledby="loan-history-title"><h3 id="loan-history-title"><HistoryIcon size={18}/> {t("Borrowing history")}</h3>{historyError?<p className="details-muted">{t("Your history could not be loaded. Try again later.")}</p>:!history?<p className="details-muted" role="status"><LoaderCircle size={15} className="reader-spinner"/> {t("Loading…")}</p>:history.length?<ul>{history.map(item=>{const book=byId.get(item.bookId);return <li key={item.id}><div><strong>{item.title}</strong><small>{item.author}</small></div><span>{pastStatus(item,translator)}</span>{book&&<button className="toolbar-button" onClick={()=>setDetails(book)}>{t("Borrow again")}</button>}</li>;})}</ul>:<p className="details-muted">{t("Books you return appear here.")}</p>}</section>}
  </section><footer className="shelf-footer">{!library.user&&<span>{t("Sign in to save your progress.")}</span>}{library.user&&<button className="link-button" onClick={()=>setSuggesting("")}><Lightbulb size={15}/> {t("Suggest a book")}</button>}<button className="link-button" onClick={onImport}>{t("Open a personal file")}</button></footer>
  {details&&<BookDetails key={details.id} book={books.find(book=>book.id===details.id)||details} books={books} library={library} cover={renderCover} onRead={openEntry} onSelect={setDetails} onShare={book=>setSharing({title:book.title,url:shareUrl({book:book.id})})} onTag={filterByTag} onClose={()=>setDetails(null)}/>}
  {openList&&<ListView key={openList.id} listId={openList.id} initial={openList.initial} library={library} books={books} onPick={setDetails} onRead={openEntry} onShare={shareList} onClose={()=>setOpenList(null)}/>}
  {sharing&&<ShareDialog title={sharing.title} url={sharing.url} onClose={()=>setSharing(null)}/>}
  {suggesting!==null&&<SuggestDialog library={library} books={books} initialTitle={suggesting} onOpenBook={setDetails} onClose={()=>setSuggesting(null)}/>}
  {lendingBook&&<LendingDialog book={books.find(book=>book.id===lendingBook.id)||lendingBook} library={library} onRead={onOpen} onClose={()=>setLendingBook(null)}/>}
 </main>;
}
