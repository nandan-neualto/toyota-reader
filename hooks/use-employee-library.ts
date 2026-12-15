"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {BookEntry} from "@/lib/catalog";
import {api,ApiError,bindEmployee,emptyRecord,readProfile,writeProfile,catalogCache,cachedFile,storeFile,type Employee,type ProfileStore,type ReadingRecord} from "@/lib/employee-library";

import {trackReadingLocation,type ReadingLocation} from "@/lib/reading-progress.mjs";
import {addReadingTime} from "@/lib/reading-activity.mjs";
import type {LibraryContent} from "@/lib/library-content.mjs";
import type {Loan} from "@/lib/lending.mjs";
import type {Suggestion} from "@/lib/feedback.mjs";
import type {Locale} from "@/lib/i18n.mjs";
import type {ReaderSettings} from "@/lib/reader-settings.mjs";
import type {BookList} from "@/lib/lists.mjs";
import type {Follow,Notice} from "@/lib/notifications.mjs";
import type {OwnReview} from "@/lib/reading-stats.mjs";
import {localDate} from "@/lib/reading-activity.mjs";

export type Discovery={popular:{id:string;readers:number}[];because:{basis:string;ids:string[]}|null};

export function useEmployeeLibrary(){
 const [user,setUser]=useState<Employee|null>(null),[checking,setChecking]=useState(true),[guest,setGuest]=useState(false);
 const [books,setBooks]=useState<BookEntry[]>([]),[records,setRecords]=useState<ProfileStore["records"]>({});
 // Guests see a loading state, or a way to try again, instead of an empty library while the book list arrives.
 const [catalogLoading,setCatalogLoading]=useState(false),[catalogError,setCatalogError]=useState("");
 const [historyBooks,setHistoryBooks]=useState<BookEntry[]>([]),[content,setContent]=useState<LibraryContent|null>(null),[loans,setLoans]=useState<Loan[]>([]);
 const saveTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [pendingCount,setPendingCount]=useState(0),[syncing,setSyncing]=useState(false),[message,setMessage]=useState("");
 const [deviceSaved,setDeviceSaved]=useState(true),storageWorks=useRef(true);
 const [closing,setClosing]=useState(false),completion=useRef<Promise<void>>(Promise.resolve());
 const [conflicts,setConflicts]=useState<Record<string,ReadingRecord>>({});
 const person=useRef<Employee|null>(null),store=useRef<ProfileStore>({records:{},pending:{}}),running=useRef(false),generation=useRef(0),conflictRef=useRef<Record<string,ReadingRecord>>({});
 const volatileProfiles=useRef<Record<string,ProfileStore>>({});
 // Home-page content (announcements, staff picks, collection notes) is optional: the library works without it.
 // Loans, waiting places and copies set aside for collection; the library works without them.
 const loadLoans=useCallback(async(epoch:number)=>{try{const result=await api<{loans:Loan[]}>("/api/loans");if(epoch===generation.current)setLoans(result.loans);}catch{}},[]);
 // Suggestions the employee made, and their reading goal for this year; the library works without them.
 const [suggestions,setSuggestions]=useState<Suggestion[]>([]),[goal,setGoal]=useState<number|null>(null),[myReviews,setMyReviews]=useState<OwnReview[]>([]);
 const loadExtras=useCallback(async(epoch:number)=>{try{const [made,target]=await Promise.all([api<{suggestions:Suggestion[]}>("/api/suggestions"),api<{goal:{books:number|null}}>("/api/goal?year="+new Date().getFullYear())]);if(epoch===generation.current){setSuggestions(made.suggestions);setGoal(target.goal.books);}}catch{}
  // The employee's own ratings feed their stats and badges.
  try{const own=await api<{reviews:OwnReview[]}>("/api/me/reviews");if(epoch===generation.current)setMyReviews(own.reviews);}catch{}},[]);
 const refreshMyReviews=useCallback(async()=>{const epoch=generation.current;try{const own=await api<{reviews:OwnReview[]}>("/api/me/reviews");if(epoch===generation.current)setMyReviews(own.reviews);}catch{}},[]);
 // Discovery rows, lists, learning paths, notices and follows; the library works without them.
 const [discovery,setDiscovery]=useState<Discovery|null>(null),[lists,setLists]=useState<BookList[]>([]),[paths,setPaths]=useState<BookList[]>([]);
 const [notices,setNotices]=useState<{notices:Notice[];unread:number}>({notices:[],unread:0}),[follows,setFollows]=useState<Follow[]>([]);
 const loadNotices=useCallback(async(epoch:number)=>{try{const result=await api<{notices:Notice[];unread:number}>("/api/notifications");if(epoch===generation.current)setNotices(result);}catch{}},[]);
 const loadSocial=useCallback(async(epoch:number)=>{
  const [found,mine,published,followed]=await Promise.allSettled([api<Discovery>("/api/discover?today="+localDate()),api<{lists:BookList[]}>("/api/lists"),api<{paths:BookList[]}>("/api/paths"),api<{follows:Follow[]}>("/api/follows")]);
  if(epoch!==generation.current)return;
  if(found.status==="fulfilled")setDiscovery(found.value);if(mine.status==="fulfilled")setLists(mine.value.lists);if(published.status==="fulfilled")setPaths(published.value.paths);if(followed.status==="fulfilled")setFollows(followed.value.follows);
  await loadNotices(epoch);
 },[loadNotices]);
 const loadContent=useCallback(async(epoch:number)=>{try{const result=await api<{content:LibraryContent}>("/api/content");if(epoch===generation.current)setContent(result.content);}catch{}},[]);
 const channelRef=useRef<BroadcastChannel|null>(null),closingNow=useRef(false);
 const publish=useCallback(()=>{setRecords({...store.current.records});setHistoryBooks(store.current.books||[]);setPendingCount(Object.keys(store.current.pending).length);},[]);
 const persist=useCallback(()=>{if(!person.current)return;try{writeProfile(person.current.id,store.current);storageWorks.current=true;setDeviceSaved(true);}catch{storageWorks.current=false;setDeviceSaved(false);setMessage("Device storage is unavailable. Keep this page open until your changes reach the server.");}publish();},[publish]);
 const flush=useCallback(async()=>{
  const employee=person.current;if(!employee)return;if(running.current){await completion.current;return;}
  let finishWait!:()=>void;completion.current=new Promise<void>(resolve=>{finishWait=resolve;});
  const epoch=generation.current;running.current=true;setSyncing(true);
  try{
   for(const id of Object.keys(store.current.pending)){
    if(epoch!==generation.current)break;
    if(conflictRef.current[id])continue;
    const pending=store.current.pending[id];if(!pending)continue;
    try{
     const result=await api<{record:ReadingRecord}>("/api/reading/"+id,{method:"PUT",body:JSON.stringify(pending),signal:AbortSignal.timeout(8000)});
     if(epoch!==generation.current)break;
     const current=store.current.pending[id];
     if(current?.mutationId===pending.mutationId){store.current.records[id]=result.record;delete store.current.pending[id];}
     else if(current){current.expectedVersion=result.record.version;current.record.version=result.record.version;store.current.records[id]={...store.current.records[id],version:result.record.version};}
     persist();
    }catch(error){
     if(epoch!==generation.current)break;
     if(error instanceof ApiError&&error.status===409){const cloud=(error.data as {record:ReadingRecord}).record;conflictRef.current={...conflictRef.current,[id]:cloud};setConflicts({...conflictRef.current});continue;}
     setMessage(error instanceof ApiError?error.message:storageWorks.current?"Offline — your saved changes will sync when this connection returns.":"Offline and device storage is unavailable. Keep this tab open until your changes reach the server.");break;
    }
   }
  }finally{running.current=false;finishWait();if(epoch===generation.current){setSyncing(false);if(!Object.keys(store.current.pending).length)setMessage("");}}
 },[persist]);
 const adopt=useCallback(async(employee:Employee)=>{
  const epoch=++generation.current;person.current=employee;bindEmployee(employee.id);setUser(employee);setGuest(false);setMessage("");
  channelRef.current?.postMessage({type:"sign-in",id:employee.id});
  conflictRef.current={};setConflicts({});
  try{store.current=volatileProfiles.current[employee.id]||readProfile(employee.id);}catch{store.current={records:{},pending:{}};setMessage("Local cache could not be read. Loading your server progress.");}publish();
  try{
   const [catalog,profile]=await Promise.all([api<{books:BookEntry[]}>("/api/catalog"),api<{records:ProfileStore["records"];books?:BookEntry[]}>("/api/profile")]);
   if(epoch!==generation.current)return;
   setBooks(catalog.books);try{catalogCache(employee.id,catalog.books);}catch{}
   void loadContent(epoch);void loadLoans(epoch);void loadExtras(epoch);void loadSocial(epoch);
   const merged={...profile.records};
   for(const [id,pending] of Object.entries(store.current.pending)){
    const cloud=profile.records[id]||emptyRecord();
    if(cloud.lastMutationId===pending.mutationId){delete store.current.pending[id];continue;}
    merged[id]=pending.record;
    if(cloud.version!==pending.expectedVersion)conflictRef.current[id]=cloud;
   }
   store.current.records=merged;store.current.books=profile.books||catalog.books.filter(book=>!!merged[book.id]);setConflicts({...conflictRef.current});persist();void flush();
  }catch(error){
   if(epoch!==generation.current)return;
   try{setBooks(catalogCache(employee.id));}catch{setBooks([]);}
   setMessage(error instanceof ApiError?error.message:"The library is offline. Downloaded books and local progress remain available.");
  }
 },[publish,persist,flush,loadContent,loadLoans,loadExtras,loadSocial]);
 useEffect(()=>{let cancelled=false;void (async()=>{try{
   const signedOut=localStorage.getItem("toyota-library-signed-out");if(signedOut){try{await api("/api/logout",{method:"POST",body:"{}",headers:signedOut!=="1"?{"X-Library-User":signedOut}:{}});}catch(error){if(!(error instanceof ApiError&&error.status===401))throw error;}localStorage.removeItem("toyota-library-signed-out");return;}
   const response=await api<{user:Employee}>("/api/session");if(!cancelled)await adopt(response.user);
  }catch(error){if(!cancelled&&!(error instanceof ApiError&&error.status===401))setMessage("Connect to the library server to sign in. Guest reading is available.");}finally{if(!cancelled)setChecking(false);}})();return()=>{cancelled=true;};},[adopt]);
 useEffect(()=>{const online=()=>{void flush();if(!person.current)try{const signedOut=localStorage.getItem("toyota-library-signed-out");if(signedOut)void api("/api/logout",{method:"POST",body:"{}",headers:signedOut!=="1"?{"X-Library-User":signedOut}:{}}).then(()=>{localStorage.removeItem("toyota-library-signed-out");setMessage("");}).catch(error=>{if(error instanceof ApiError&&error.status===401)localStorage.removeItem("toyota-library-signed-out");});}catch{}};window.addEventListener("online",online);const interval=setInterval(online,5000);return()=>{window.removeEventListener("online",online);clearInterval(interval);};},[flush]);
 const login=useCallback(async(employeeId:string,pin:string)=>{const result=await api<{user:Employee}>("/api/session",{method:"POST",body:JSON.stringify({employeeId,pin})});try{localStorage.removeItem("toyota-library-signed-out");}catch{}setChecking(true);try{await adopt(result.user);}finally{setChecking(false);}},[adopt]);
 const logout=useCallback(async()=>{
  if(closingNow.current)return;closingNow.current=true;
  // Hide the account while the last save completes; revoke the session afterward.
  setClosing(true);setChecking(true);if(saveTimer.current)clearTimeout(saveTimer.current);
  const signoutId=person.current?.id;
  const before=Object.values(store.current.pending).map(p=>p.mutationId).join(',');await flush();
  if(Object.keys(store.current.pending).length&&before!==Object.values(store.current.pending).map(p=>p.mutationId).join(','))await flush();
  const memoryOnly=!!person.current&&!storageWorks.current&&!!Object.keys(store.current.pending).length;
  if(memoryOnly)volatileProfiles.current[person.current!.id]=store.current;
  generation.current++;person.current=null;setUser(null);setGuest(false);setHistoryBooks([]);store.current={records:{},pending:{}};setRecords({});setPendingCount(0);setSyncing(false);conflictRef.current={};setConflicts({});setBooks([]);setContent(null);setLoans([]);setSuggestions([]);setMyReviews([]);setGoal(null);setDiscovery(null);setLists([]);setPaths([]);setNotices({notices:[],unread:0});setFollows([]);setMessage("");
  if(signoutId)channelRef.current?.postMessage({type:"sign-out",id:signoutId});
  try{localStorage.setItem("toyota-library-signed-out",signoutId||"1");}catch{}
  try{await api("/api/logout",{method:"POST",body:"{}",signal:AbortSignal.timeout(8000),headers:signoutId?{"X-Library-User":signoutId}:{}});localStorage.removeItem("toyota-library-signed-out");if(memoryOnly)setMessage("Some changes are only in this tab. Keep it open and sign in again when online to sync them.");}catch{setMessage(memoryOnly?"Some changes are only in this tab. Keep it open and sign in again when online to sync them.":"You are signed out on this screen. Reconnect so the server can finish ending your session.");}finally{bindEmployee(null);closingNow.current=false;setClosing(false);setChecking(false);}
 },[flush]);
 useEffect(()=>{if(typeof BroadcastChannel==="undefined")return;const channel=new BroadcastChannel("toyota-library-accounts");channelRef.current=channel;channel.onmessage=event=>{const active=person.current,data=event.data;if(active&&((data?.type==="sign-in"&&data.id!==active.id)||(data?.type==="sign-out"&&data.id===active.id)))void logout();};return()=>{channel.close();channelRef.current=null;};},[logout]);
 const update=useCallback((bookId:string,change:Partial<ReadingRecord>)=>{
  if(!person.current)return;
  const old=store.current.records[bookId]||emptyRecord();const record={...old,...change};
  const previous=store.current.pending[bookId];
  store.current.records[bookId]=record;store.current.pending[bookId]={record,expectedVersion:previous?.expectedVersion??old.version,mutationId:crypto.randomUUID()};persist();
  if(saveTimer.current)clearTimeout(saveTimer.current);saveTimer.current=setTimeout(()=>{void flush();},700);
 },[persist,flush]);
 const recordLocation=useCallback((bookId:string,location:ReadingLocation)=>{
  if(!person.current)return;update(bookId,trackReadingLocation(store.current.records[bookId]||emptyRecord(),location));
 },[update]);
 useEffect(()=>{const saveWhenHidden=()=>{if(document.visibilityState==="hidden")void flush();};document.addEventListener("visibilitychange",saveWhenHidden);window.addEventListener("pagehide",flush);return()=>{document.removeEventListener("visibilitychange",saveWhenHidden);window.removeEventListener("pagehide",flush);if(saveTimer.current)clearTimeout(saveTimer.current);};},[flush]);
 // Reading time is added to the freshest stored record so back-to-back saves never overwrite each other.
 const recordReadingTime=useCallback((bookId:string,seconds:number)=>{
  if(!person.current||seconds<1)return;update(bookId,{activity:addReadingTime((store.current.records[bookId]||emptyRecord()).activity,seconds)});
 },[update]);
 const resolveConflict=useCallback((bookId:string,useLocal:boolean)=>{
  const cloud=conflictRef.current[bookId];if(!cloud)return;
  if(useLocal&&store.current.pending[bookId]){store.current.pending[bookId].expectedVersion=cloud.version;store.current.pending[bookId].mutationId=crypto.randomUUID();}
  else{store.current.records[bookId]=cloud;delete store.current.pending[bookId];}
  delete conflictRef.current[bookId];setConflicts({...conflictRef.current});persist();void flush();
 },[persist,flush]);
 const refresh=useCallback(async()=>{
  const employee=person.current,epoch=generation.current;if(!employee)return;
  const [catalog,profile]=await Promise.all([api<{books:BookEntry[]}>("/api/catalog"),api<{books?:BookEntry[]}>("/api/profile")]);
  if(epoch!==generation.current||person.current?.id!==employee.id)return;
  setBooks(catalog.books);store.current.books=profile.books||catalog.books.filter(book=>!!store.current.records[book.id]);persist();
  try{catalogCache(employee.id,catalog.books);}catch{}
  await Promise.all([loadContent(epoch),loadLoans(epoch),loadExtras(epoch),loadSocial(epoch)]);
 },[persist,loadContent,loadLoans,loadExtras,loadSocial]);
 // Each lending action returns the employee's loans; the catalogue is refreshed for the new availability.
 const lend=useCallback(async(path:string,body:object={})=>{const result=await api<{loans:Loan[]}>(path,{method:"POST",body:JSON.stringify(body)});setLoans(result.loans);void refresh().catch(()=>{});return result.loans;},[refresh]);
 const borrow=useCallback((bookId:string)=>lend("/api/loans",{bookId}),[lend]);
 const returnLoan=useCallback((loanId:string)=>lend(`/api/loans/${loanId}/return`),[lend]);
 const renewLoan=useCallback((loanId:string)=>lend(`/api/loans/${loanId}/renew`),[lend]);
 const cancelLoan=useCallback((loanId:string)=>lend(`/api/loans/${loanId}/cancel`),[lend]);
 const markLoanSeen=useCallback(async(loanId:string)=>{setLoans(list=>list.map(loan=>loan.id===loanId?{...loan,notified:true}:loan));try{await api(`/api/loans/${loanId}/seen`,{method:"POST",body:"{}"});}catch{}},[]);
 const suggestBook=useCallback(async(input:{title:string;author:string;reason:string;link:string})=>{const result=await api<{suggestions:Suggestion[]}>("/api/suggestions",{method:"POST",body:JSON.stringify(input)});setSuggestions(result.suggestions);},[]);
 const withdrawSuggestion=useCallback(async(id:string)=>{const result=await api<{suggestions:Suggestion[]}>("/api/suggestions/"+id,{method:"DELETE"});setSuggestions(result.suggestions);},[]);
 const markSuggestionSeen=useCallback(async(id:string)=>{setSuggestions(list=>list.map(item=>item.id===id?{...item,notified:true}:item));try{await api("/api/suggestions/"+id+"/seen",{method:"POST",body:"{}"});}catch{}},[]);
 // Language and reading settings are saved with the account; the signed-in employee is updated with what the server kept.
 const saveSettings=useCallback(async(change:{locale?:Locale;readerSettings?:ReaderSettings})=>{if(!person.current)return;const id=person.current.id;const result=await api<{user:Employee}>("/api/account/settings",{method:"PUT",body:JSON.stringify(change)});if(person.current?.id===id){person.current=result.user;setUser(result.user);}},[]);
 // New notices arrive while the library is open: checked every two minutes.
 useEffect(()=>{if(!user)return;const timer=setInterval(()=>{if(document.visibilityState!=="hidden")void loadNotices(generation.current);},120000);return()=>clearInterval(timer);},[user,loadNotices]);
 const markNoticesRead=useCallback(async(ids:string[]|"all")=>{setNotices(old=>{const read=old.notices.map(notice=>ids==="all"||ids.includes(notice.id)?{...notice,read:true}:notice);return {notices:read,unread:read.filter(notice=>!notice.read).length};});try{setNotices(await api<{notices:Notice[];unread:number}>("/api/notifications/read",{method:"POST",body:JSON.stringify({ids})}));}catch{}},[]);
 const toggleFollow=useCallback(async(follow:Follow)=>{const following=follows.some(item=>item.kind===follow.kind&&item.value===follow.value);const result=await api<{follows:Follow[]}>(following?"/api/follows/remove":"/api/follows",{method:"POST",body:JSON.stringify(follow)});setFollows(result.follows);return !following;},[follows]);
 const recommend=useCallback((input:{employeeId:string;bookId:string;note:string})=>api("/api/recommendations",{method:"POST",body:JSON.stringify(input)}),[]);
 const createList=useCallback(async(input:{title:string;description?:string;bookIds?:string[];shared?:boolean})=>{const result=await api<{id:string;lists:BookList[]}>("/api/lists",{method:"POST",body:JSON.stringify(input)});setLists(result.lists);return result.id;},[]);
 const updateList=useCallback(async(id:string,input:{title:string;description:string;bookIds:string[];shared:boolean})=>{const result=await api<{lists:BookList[]}>("/api/lists/"+id,{method:"PUT",body:JSON.stringify(input)});setLists(result.lists);},[]);
 const deleteList=useCallback(async(id:string)=>{const result=await api<{lists:BookList[]}>("/api/lists/"+id,{method:"DELETE"});setLists(result.lists);},[]);
 const toggleListBook=useCallback(async(id:string,bookId:string,add:boolean)=>{const result=await api<{lists:BookList[]}>(`/api/lists/${id}/books`,{method:"POST",body:JSON.stringify({bookId,add})});setLists(result.lists);},[]);
 // A search that found nothing is reported once per visit, without saying who searched.
 const missed=useRef(new Set<string>());
 const reportSearchMiss=useCallback((query:string)=>{const text=query.trim().toLocaleLowerCase();if(!person.current||text.length<2||missed.current.has(text))return;missed.current.add(text);void api("/api/search-misses",{method:"POST",body:JSON.stringify({query:text})}).catch(()=>{});},[]);
 const saveGoal=useCallback(async(books:number)=>{const result=await api<{goal:{books:number|null}}>("/api/goal?year="+new Date().getFullYear(),{method:"PUT",body:JSON.stringify({books})});setGoal(result.goal.books);},[]);
 const loadBook=useCallback(async(book:BookEntry)=>{
  if(book.file)return book;
  if(book.format==="print")throw new Error("This is a printed book. Request a copy from the library.");
  const id=person.current?.id,publicFile=!!book.url?.startsWith("/books/");
  // Guests open built-in books by their public address; PDFs stream, EPUBs are read whole.
  if(!id&&(!publicFile||book.format==="pdf"))return book;
  let file:File|undefined;if(id&&!book.lending)try{file=await cachedFile(id,book.id);}catch{}
  if(!file){const response=publicFile?await fetch(book.url!):await fetch(book.url!,{credentials:"same-origin",cache:"no-store",headers:{"X-Library-User":id!}});if(!response.ok){let reason="";try{reason=((await response.json()) as {error?:string}).error||"";}catch{}throw new Error(response.status===503&&reason?reason:"This book is unavailable. Reconnect or ask the library administrator.");}file=new File([await response.blob()],book.title+"."+book.format,{type:book.format==="pdf"?"application/pdf":"application/epub+zip"});}
  return {...book,file};
 },[]);
 const download=useCallback(async(book:BookEntry)=>{if(!person.current)return;const id=person.current.id,entry=await loadBook(book);let file=entry.file;if(!file){const response=await fetch(entry.url!);if(!response.ok)throw new Error("The book could not be downloaded.");file=new File([await response.blob()],book.title+"."+book.format);}if(person.current?.id!==id)throw new Error("Your account changed before the download finished. Try again after signing in.");await storeFile(id,book.id,file);},[loadBook]);
 // Guests browse the built-in books listed by the server.
 const startGuest=useCallback(async()=>{setGuest(true);setCatalogLoading(true);setCatalogError("");try{const result=await api<{books:BookEntry[]}>("/api/library/built-in");if(!person.current)setBooks(result.books);}catch{if(!person.current)setCatalogError("The book list could not be loaded. Check the connection and try again.");}finally{setCatalogLoading(false);}},[]);
 return {user,checking,closing,guest,setGuest,startGuest,catalogLoading,catalogError,content,setContent,loans,suggestions,goal,myReviews,refreshMyReviews,suggestBook,withdrawSuggestion,markSuggestionSeen,saveGoal,saveSettings,discovery,lists,paths,notices,follows,markNoticesRead,toggleFollow,recommend,createList,updateList,deleteList,toggleListBook,reportSearchMiss,borrow,returnLoan,renewLoan,cancelLoan,markLoanSeen,books,historyBooks,records,pendingCount,syncing,deviceSaved,message,conflicts,login,logout,update,recordLocation,recordReadingTime,flush,refresh,resolveConflict,loadBook,download};
}
export type EmployeeLibrary=ReturnType<typeof useEmployeeLibrary>;
