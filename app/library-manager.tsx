"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Upload,Users,BookOpen,Check,LoaderCircle,FileText,Plus,RefreshCw,Download,X,SlidersHorizontal,ImagePlus,House,FolderTree,ChartColumn,History,ArrowLeftRight,MessageSquareText,Route} from "lucide-react";
import {LendingPanel} from "./lending-admin";
import {FeedbackPanel} from "./feedback-admin";
import {PathsPanel} from "./paths-admin";
import {useContentEditor,HomePanel,CollectionsPanel,InsightsPanel,ActivityPanel} from "./library-cms";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {api,ApiError,type Employee} from "@/lib/employee-library";
import {parseEmployeeCsv} from "@/lib/employee-csv.mjs";
import {catalogCsv,filterCatalog,filterEmployees,paginateRecords,selectVisibleBooks} from "@/lib/catalog-controls.mjs";
import type {BookEntry} from "@/lib/catalog";
import {splitTags} from "@/lib/book-metadata.mjs";
import {createCover,imageCover} from "@/lib/book-covers";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";

import {useT,type Translator} from "./i18n";
type AccountInput={employeeId:string;name:string;pin:string;role:string};
type UploadItem={file:File;status:string;state:"waiting"|"uploading"|"done"|"error"};
type Limits={maxFileBytes:number;convertsMobi:boolean;files?:string};
type CatalogResult={books:BookEntry[];usage:Record<string,number>;storage?:{usedBytes:number;limitBytes:number};limits?:Limits};
const languageNames:Record<string,string>={en:"English",ja:"Japanese",kn:"Kannada",hi:"Hindi"};
const message=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;
const defaultLimits:Limits={maxFileBytes:50*1024*1024,convertsMobi:false};
const fileSizeLimit=(limits:Limits)=>`${Math.round(limits.maxFileBytes/1024/1024)} MB`;
// MOBI and Kindle files are offered only when the server can convert them to EPUB.
const fileProblem=(file:File,limits:Limits,t:Translator["t"])=>{
 const mobi=/\.(mobi|azw3?)$/i.test(file.name);
 if(!/\.(pdf|epub)$/i.test(file.name)&&!(mobi&&limits.convertsMobi))return mobi?t("MOBI books need converting to EPUB first. Ask IT to install Calibre on the library server."):limits.convertsMobi?t("Choose a PDF, EPUB or MOBI file."):t("Choose a PDF or EPUB file.");
 if(file.size===0)return t("This file is empty.");
 if(file.size>limits.maxFileBytes)return t("File exceeds {size}.",{size:fileSizeLimit(limits)});
 return "";
};
const storageSize=(bytes:number)=>`${(Math.max(0,bytes)/1024/1024).toLocaleString(undefined,{maximumFractionDigits:1})} MB`;

function RecordPagination({label,page,pages,size,from,to,total,onPage,onSize,disabled}:{label:string;page:number;pages:number;size:number;from:number;to:number;total:number;onPage:(page:number)=>void;onSize:(size:number)=>void;disabled:boolean}){
 const {t}=useT();
 return <nav className="manager-pagination" aria-label={t("{label} pagination",{label})}>
  <p role="status">{t("Showing {from}–{to} of {total}",{from,to,total})}</p>
  <label>{t("{label} per page",{label})}<select value={size} onChange={event=>onSize(Number(event.target.value))} disabled={disabled}>{[25,50,100].map(value=><option key={value} value={value}>{value}</option>)}</select></label>
  <div className="manager-page-buttons"><button className="toolbar-button" aria-label={t("First page")} disabled={disabled||page===1} onClick={()=>onPage(1)}>{t("First")}</button><button className="toolbar-button" aria-label={t("Previous page")} disabled={disabled||page===1} onClick={()=>onPage(page-1)}>{t("Previous")}</button><span>{t("Page {page} of {total}",{page,total:pages})}</span><button className="toolbar-button" aria-label={t("Next page")} disabled={disabled||page===pages} onClick={()=>onPage(page+1)}>{t("Next")}</button><button className="toolbar-button" aria-label={t("Last page")} disabled={disabled||page===pages} onClick={()=>onPage(pages)}>{t("Last")}</button></div>
 </nav>;
}

export default function LibraryManager({library,onClose,onBusyChange}:{library:EmployeeLibrary;onClose:()=>void;onBusyChange:(busy:boolean)=>void}){
 const {t,tn}=useT();
 const [tab,setTab]=useState("books"),[books,setBooks]=useState<BookEntry[]>([]),[employees,setEmployees]=useState<Employee[]>([]),[usage,setUsage]=useState<Record<string,number>>({});
 const [loading,setLoading]=useState(true),[catalogReady,setCatalogReady]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [storage,setStorage]=useState<CatalogResult["storage"]>(),[limits,setLimits]=useState<Limits>(defaultLimits);
 const validFile=(file:File)=>!fileProblem(file,limits,t);
 const [selected,setSelected]=useState<string[]>([]),[bulkCategory,setBulkCategory]=useState(""),[bulkAuthor,setBulkAuthor]=useState(""),[bulkLanguage,setBulkLanguage]=useState(""),[bulkSeries,setBulkSeries]=useState(""),[bulkTags,setBulkTags]=useState("");
 const [bookQuery,setBookQuery]=useState(""),[bookStatus,setBookStatus]=useState("all"),[bookCollection,setBookCollection]=useState(""),[bookFormat,setBookFormat]=useState("all"),[bookLanguage,setBookLanguage]=useState(""),[bookSort,setBookSort]=useState("title");
 const [bookQuality,setBookQuality]=useState("all"),[bookPageSize,setBookPageSize]=useState(25),[bookPagination,setBookPagination]=useState({key:"",page:1});
 const [employeeQuery,setEmployeeQuery]=useState(""),[employeeRole,setEmployeeRole]=useState("all"),[employeeStatus,setEmployeeStatus]=useState("all"),[employeePageSize,setEmployeePageSize]=useState(25),[employeePagination,setEmployeePagination]=useState({key:"",page:1});
 const [items,setItems]=useState<UploadItem[]>([]),[uploading,setUploading]=useState(false),[category,setCategory]=useState("General"),[author,setAuthor]=useState("Toyota library"),[language,setLanguage]=useState("en");
 // Every upload records why Toyota may share it.
 const [licence,setLicence]=useState(""),[rightsConfirmed,setRightsConfirmed]=useState(false);
 const [edit,setEdit]=useState<BookEntry|null>(null),[account,setAccount]=useState<Employee|null>(null),[replacement,setReplacement]=useState(""),[saving,setSaving]=useState(false),[bulkProgress,setBulkProgress]=useState<{completed:number;total:number}|null>(null);
 const [employeeId,setEmployeeId]=useState(""),[name,setName]=useState(""),[pin,setPin]=useState(""),[role,setRole]=useState("employee"),[batch,setBatch]=useState<AccountInput[]>([]),[results,setResults]=useState<Array<{employeeId:string;ok?:boolean;error?:string}>>([]);
 const uploadController=useRef<AbortController|null>(null),refreshController=useRef<AbortController|null>(null),refreshSequence=useRef(0),importSequence=useRef(0),closed=useRef(false),operation=useRef(false),importInput=useRef<HTMLInputElement>(null),bookInput=useRef<HTMLInputElement>(null),selectAllInput=useRef<HTMLInputElement>(null);
 const [coverProgress,setCoverProgress]=useState<{completed:number;total:number}|null>(null),[coverNotice,setCoverNotice]=useState(""),coverInput=useRef<HTMLInputElement>(null);
 const editor=useContentEditor(library);
 const busy=uploading||saving||editor.saving;
 const refreshLibrary=library.refresh;
 const filteredBooks=useMemo(()=>filterCatalog(books,{query:bookQuery,status:bookStatus,collection:bookCollection,format:bookFormat,language:bookLanguage,sort:bookSort,quality:bookQuality},usage),[books,bookQuery,bookStatus,bookCollection,bookFormat,bookLanguage,bookSort,bookQuality,usage]);
 const filteredEmployees=useMemo(()=>filterEmployees(employees,{query:employeeQuery,role:employeeRole,status:employeeStatus}),[employees,employeeQuery,employeeRole,employeeStatus]);
 // A new filter, ordering or result set starts at page one without an effect or a stale page flash.
 const bookPageKey=JSON.stringify([bookQuery,bookStatus,bookCollection,bookFormat,bookLanguage,bookSort,bookQuality,bookPageSize,filteredBooks.map(book=>book.id)]);
 const employeePageKey=JSON.stringify([employeeQuery,employeeRole,employeeStatus,employeePageSize,filteredEmployees.map(employee=>employee.id)]);
 const bookPage=paginateRecords(filteredBooks,bookPagination.key===bookPageKey?bookPagination.page:1,bookPageSize);
 const employeePage=paginateRecords(filteredEmployees,employeePagination.key===employeePageKey?employeePagination.page:1,employeePageSize);
 const missingCovers=useMemo(()=>books.filter(book=>!book.cover&&book.active!==false&&!book.builtIn&&book.format!=="print"),[books]);
 const collections=useMemo(()=>[...new Set(books.map(book=>book.category||""))].filter(Boolean).sort((a,b)=>a.localeCompare(b)),[books]);
 const languages=useMemo(()=>[...new Set([...Object.keys(languageNames),...books.map(book=>book.language)])].filter(Boolean).sort(),[books]);
 const visibleIds=bookPage.items.map(book=>book.id);
 const resultIds=new Set(filteredBooks.map(book=>book.id));
 const visibleSelected=selected.filter(id=>visibleIds.includes(id)).length;
 const resultSelected=selected.filter(id=>resultIds.has(id)).length;
 const allVisibleSelected=visibleIds.length>0&&visibleSelected===visibleIds.length;
 const hasFilters=!!bookQuery.trim()||bookStatus!=="all"||!!bookCollection||bookFormat!=="all"||!!bookLanguage||bookQuality!=="all";
 const hasEmployeeFilters=!!employeeQuery.trim()||employeeRole!=="all"||employeeStatus!=="all";
 const processedUploads=items.filter(item=>item.state==="done"||item.state==="error").length;
 const successfulUploads=items.filter(item=>item.state==="done").length;
 const retryableUploads=items.filter(item=>item.state!=="done"&&validFile(item.file)).length;
 const metadataChange={...(bulkCategory.trim()?{category:bulkCategory.trim()}:{}),...(bulkAuthor.trim()?{author:bulkAuthor.trim()}:{}),...(bulkLanguage?{language:bulkLanguage}:{}),...(bulkSeries.trim()?{series:bulkSeries.trim()}:{})};
 // Tags are added to each selected book's own tags rather than replacing them.
 const addedTags=splitTags(bulkTags),metadataChanges=!!Object.keys(metadataChange).length||addedTags.length>0;
 const applyMetadata=(book:BookEntry)=>({...metadataChange,...(addedTags.length?{tags:[...new Set([...(book.tags||[]),...addedTags])]}:{})});

 useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
 useEffect(()=>{if(selectAllInput.current)selectAllInput.current.indeterminate=visibleSelected>0&&!allVisibleSelected;},[visibleSelected,allVisibleSelected]);
 // A quiet refresh updates the lists without replacing the current tab with a loading screen.
 const refresh=useCallback(async(quiet=false)=>{
  refreshController.current?.abort();
  const controller=new AbortController(),sequence=++refreshSequence.current;
  refreshController.current=controller;if(!quiet){setLoading(true);setCatalogReady(false);}setError("");
  try{
   const [catalog,directory]=await Promise.all([api<CatalogResult>("/api/admin/books",{signal:controller.signal}),api<{employees:Employee[]}>("/api/admin/employees",{signal:controller.signal})]);
   if(closed.current||controller.signal.aborted||sequence!==refreshSequence.current)return false;
   setBooks(catalog.books);setUsage(catalog.usage);setStorage(catalog.storage);setLimits(catalog.limits??defaultLimits);setEmployees(directory.employees);setBookPagination({key:"",page:1});setEmployeePagination({key:"",page:1});setCatalogReady(true);return true;
  }catch(error){
   if(!controller.signal.aborted&&!closed.current&&sequence===refreshSequence.current)setError(message(error,t("Could not load the library. Refresh to try again.")));
   return false;
  }finally{if(!controller.signal.aborted&&!closed.current&&sequence===refreshSequence.current)setLoading(false);}
 },[t]);
 useEffect(()=>{closed.current=false;const start=setTimeout(()=>void refresh(),0);return()=>{closed.current=true;clearTimeout(start);refreshController.current?.abort();uploadController.current?.abort();};},[refresh]);
 function beginOperation(){if(operation.current||loading||closed.current)return false;operation.current=true;setError("");setNotice("");return true;}
 function finishOperation(){operation.current=false;if(!closed.current){setUploading(false);setSaving(false);setBulkProgress(null);}}
 function clearFilters(){setBookQuery("");setBookStatus("all");setBookCollection("");setBookFormat("all");setBookLanguage("");setBookQuality("all");setBookPagination({key:"",page:1});}
 function clearEmployeeFilters(){setEmployeeQuery("");setEmployeeRole("all");setEmployeeStatus("all");setEmployeePagination({key:"",page:1});}
 function changeBookFilter(setter:(value:string)=>void,value:string){setter(value);setBookPagination({key:"",page:1});}
 function changeEmployeeFilter(setter:(value:string)=>void,value:string){setter(value);setEmployeePagination({key:"",page:1});}
 async function syncViews(){await refresh();if(closed.current)return;try{await refreshLibrary();}catch{if(!closed.current)setError(current=>[current,t("Changes were saved, but the employee shelf could not refresh. Try Refresh.")].filter(Boolean).join(" "));}}
 function chooseFiles(files:File[]){
  if(operation.current)return;setError("");setNotice("");
  if(files.length>100){setError("Choose up to 100 books per batch.");return;}
  setItems(files.map(file=>{const problem=fileProblem(file,limits,t);return {file,state:problem?"error":"waiting",status:problem||t("Ready to upload")};}));
 }
 function clearUploads(){setItems([]);if(bookInput.current)bookInput.current.value="";}
 async function upload(){
  if(!retryableUploads||!category.trim()||!author.trim()||!beginOperation())return;
  setUploading(true);const controller=new AbortController();uploadController.current=controller;
  const pending=items.map((item,index)=>({item,index})).filter(({item})=>item.state!=="done"&&validFile(item.file));
  let succeeded=0,failed=0;
  try{
   for(const {item,index} of pending){
    if(controller.signal.aborted||closed.current)break;
    setItems(list=>list.map((entry,i)=>i===index?{...entry,state:"uploading",status:t("Uploading…")}:entry));
    const params=new URLSearchParams({filename:item.file.name,category:category.trim(),author:author.trim(),language,licence:licence.trim(),confirm:rightsConfirmed?"1":"0"});
    try{
     const result=await api<{duplicate:boolean;book:BookEntry}>("/api/admin/books?"+params,{method:"POST",body:item.file,signal:controller.signal,headers:{"Content-Type":"application/octet-stream"}});
     if(closed.current)break;succeeded++;
     // New books get a cover from their first page (PDF) or their own cover image (EPUB).
     if(!result.duplicate){
      setItems(list=>list.map((entry,i)=>i===index?{...entry,status:t("Creating cover…")}:entry));
      // A converted MOBI book gets its cover from the EPUB the server made.
      const converted=result.book.format==="epub"&&!/\.epub$/i.test(item.file.name);
      const source=converted?await fetch("/api/books/"+result.book.id+"/file",{credentials:"same-origin",cache:"no-store",signal:controller.signal}).then(response=>response.ok?response.blob():null).catch(()=>null):item.file;
      const image=source&&result.book.format!=="print"?await createCover(source,result.book.format):null;
      if(image&&!closed.current){try{await api("/api/admin/books/"+result.book.id+"/cover",{method:"PUT",body:image,signal:controller.signal,headers:{"Content-Type":image.type}});}catch{}}
      if(closed.current)break;
     }
     setItems(list=>list.map((entry,i)=>i===index?{...entry,state:"done",status:result.duplicate?result.book.active!==false?t("Already in library — skipped"):t("Already archived — restore it in catalog"):t("Added to library")}:entry));
    }catch(error){
     if(closed.current)break;failed++;
     setItems(list=>list.map((entry,i)=>i===index?{...entry,state:"error",status:controller.signal.aborted?t("Interrupted. Retry safely; duplicates are skipped."):message(error,t("Upload failed."))}:entry));
     if(error instanceof ApiError&&(error.status===401||error.status===403||error.status===409)){controller.abort();break;}
    }
   }
   if(!closed.current){await syncViews();setNotice(tn(succeeded,"{count} file processed successfully","{count} files processed successfully")+(failed?"; "+tn(failed,"{count} needs a retry","{count} need a retry"):"")+". "+(controller.signal.aborted?t("Batch stopped. Remaining files are kept for another attempt."):t("Employee reading records are preserved.")));}
  }finally{finishOperation();}
 }
 async function saveBook(event:React.FormEvent){
  event.preventDefault();if(!edit||!beginOperation())return;setSaving(true);
  try{await api("/api/admin/books/"+edit.id,{method:"PUT",body:JSON.stringify(edit)});if(!closed.current){setEdit(null);setCoverNotice("");await syncViews();setNotice("Book details saved. Archived books keep employee reading records.");}}
  catch(error){if(!closed.current)setError(message(error,t("Could not update the book. Your edits are still here.")));}finally{finishOperation();}
 }
 // One book's cover: an image the administrator chooses, the book's own first page or cover, or the designed placeholder.
 async function changeCover(source:"image"|"book"|"remove",file?:File){
  if(!edit||!beginOperation())return;setSaving(true);setCoverNotice("");
  const target=edit;
  try{
   let cover:string|undefined;
   if(source==="remove")await api("/api/admin/books/"+target.id+"/cover",{method:"DELETE"});
   else{
    let image:Blob|null=null;
    if(source==="image"){
     if(!file)return;
     if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error(t("Choose a JPEG, PNG or WebP image."));
     if(file.size>20*1024*1024)throw new Error(t("Choose an image under 20 MB."));
     image=await imageCover(file);if(!image)throw new Error(t("This image could not be read. Try another file."));
    }else{
     const response=await fetch(target.url!,{credentials:"same-origin",cache:"no-store",headers:library.user?{"X-Library-User":library.user.id}:{}});
     if(!response.ok)throw new Error(t("The book file could not be loaded. Try again later."));
     image=target.format==="print"?null:await createCover(await response.blob(),target.format);
     if(!image)throw new Error(t("This book has no first page or cover image to use. Choose an image instead."));
    }
    cover=(await api<{book:BookEntry}>("/api/admin/books/"+target.id+"/cover",{method:"PUT",body:image,headers:{"Content-Type":image.type}})).book.cover;
   }
   if(closed.current)return;
   setEdit(current=>current?.id===target.id?{...current,cover}:current);
   setCoverNotice(source==="remove"?t("Cover removed. Employees see the designed placeholder."):t("Cover saved. Employees see it the next time the library refreshes."));
   await refresh(true);void refreshLibrary().catch(()=>{});
  }catch(error){if(!closed.current)setError(message(error,t("Could not change the cover. Try again.")));}
  finally{if(coverInput.current)coverInput.current.value="";finishOperation();}
 }
 async function bulkChange(change:Partial<BookEntry>|((book:BookEntry)=>Partial<BookEntry>)){
  if(!selected.length||!beginOperation())return;
  setSaving(true);const ids=[...selected],failedIds:string[]=[],failureTitles:string[]=[];let success=0;
  setBulkProgress({completed:0,total:ids.length});
  try{
   // Merge into the latest catalog so fields outside this operation are preserved.
   const catalog=await api<CatalogResult>("/api/admin/books");
   if(closed.current)return;
   const latest=new Map(catalog.books.map(book=>[book.id,book]));
   for(let index=0;index<ids.length;index++){
    if(closed.current)return;const id=ids[index],book=latest.get(id);
    try{if(!book)throw new Error(t("Book unavailable."));await api("/api/admin/books/"+id,{method:"PUT",body:JSON.stringify({...book,...(typeof change==="function"?change(book):change)})});success++;}
    catch(error){
     failedIds.push(id);failureTitles.push(book?.title||id);
     if(error instanceof ApiError&&(error.status===401||error.status===403||error.status===409)){failedIds.push(...ids.slice(index+1));break;}
    }
    setBulkProgress({completed:index+1,total:ids.length});
   }
   if(closed.current)return;
   setSelected(failedIds);await syncViews();
   setNotice(tn(success,"{count} book updated. Employee reading records are preserved.","{count} books updated. Employee reading records are preserved.")+(failedIds.length?" "+tn(failedIds.length,"{count} remains selected for retry.","{count} remain selected for retry."):""));
   if(failedIds.length)setError(current=>[current,t("Could not update {titles}. Failed books remain selected.",{titles:failureTitles.slice(0,5).join(", ")+(failedIds.length>5?" "+t("and other selected books"):"")})].filter(Boolean).join(" "));
  }catch(error){if(!closed.current)setError(message(error,t("Could not update the selection. All books remain selected for retry.")));}
  finally{finishOperation();}
 }
 async function createMissingCovers(){
  if(!missingCovers.length||!beginOperation())return;
  setSaving(true);const list=[...missingCovers];let created=0,without=0,failed=0;setCoverProgress({completed:0,total:list.length});
  try{
   for(const [index,book] of list.entries()){
    if(closed.current)return;
    try{
     const response=await fetch(book.url!,{credentials:"same-origin",cache:"no-store",headers:library.user?{"X-Library-User":library.user.id}:{}});
     if(!response.ok)throw new ApiError(response.status,t("Book unavailable."),null);
     const image=book.format==="print"?null:await createCover(await response.blob(),book.format);
     if(!image)without++;
     else{await api("/api/admin/books/"+book.id+"/cover",{method:"PUT",body:image,headers:{"Content-Type":image.type}});created++;}
    }catch(error){failed++;if(error instanceof ApiError&&(error.status===401||error.status===403))break;}
    if(!closed.current)setCoverProgress({completed:index+1,total:list.length});
   }
   if(closed.current)return;
   await syncViews();
   setNotice(`${created} ${created===1?"cover":"covers"} created.${without?` ${without} ${without===1?"book has":"books have"} no cover image and keep the designed placeholder.`:""}${failed?` ${failed} could not be processed. Try again later.`:""}`);
  }finally{if(!closed.current)setCoverProgress(null);finishOperation();}
 }
 function exportCatalog(){
  if(busy||loading||!catalogReady||!filteredBooks.length)return;
  const url=URL.createObjectURL(new Blob([catalogCsv(filteredBooks,usage)],{type:"text/csv;charset=utf-8"})),link=document.createElement("a");
  link.href=url;link.download=`toyota-catalog-${new Date().toISOString().slice(0,10)}.csv`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
  setNotice(tn(filteredBooks.length,"Exported all {count} matching book across every page. Japanese and Kannada text are preserved in the CSV.","Exported all {count} matching books across every page. Japanese and Kannada text are preserved in the CSV."));
 }
 async function addEmployees(entries:AccountInput[]){
  if(!beginOperation())return;setSaving(true);setResults([]);
  try{const response=await api<{results:typeof results}>("/api/admin/employees",{method:"POST",body:JSON.stringify({employees:entries})});if(closed.current)return;setResults(response.results);setPin("");setBatch([]);if(importInput.current)importInput.current.value="";await refresh();}
  catch(error){if(!closed.current)setError(message(error,t("Could not create accounts.")));}finally{finishOperation();}
 }
 async function importEmployees(file?:File){
  if(operation.current)return;setError("");const sequence=++importSequence.current;if(!file){setBatch([]);return;}
  try{if(file.size>200000)throw new Error(t("Choose a CSV smaller than 200 KB."));const parsed=parseEmployeeCsv(await file.text());if(!closed.current&&sequence===importSequence.current&&!operation.current)setBatch(parsed);}
  catch(error){if(!closed.current&&sequence===importSequence.current){setBatch([]);setError(message(error,t("Could not read this CSV.")));}}
 }
 async function saveAccount(event:React.FormEvent){
  event.preventDefault();if(!account||!beginOperation())return;setSaving(true);
  try{await api("/api/admin/employees/"+account.id,{method:"PUT",body:JSON.stringify({active:account.active,...(replacement?{pin:replacement}:{})})});if(closed.current)return;setAccount(null);setReplacement("");await refresh();setNotice("Employee access updated. PIN changes or paused access end existing sessions.");}
  catch(error){if(!closed.current)setError(message(error,t("Could not update access.")));}finally{finishOperation();}
 }

 return <Dialog open onOpenChange={open=>{if(!open&&!operation.current&&(!editor.dirty||window.confirm(t("Discard your unsaved home page changes?"))))onClose();}}>
  <DialogContent className="library-manager" onEscapeKeyDown={event=>{if(operation.current)event.preventDefault();}} onPointerDownOutside={event=>{if(operation.current)event.preventDefault();}}>
   <DialogTitle>{t("Library administration")}</DialogTitle><DialogDescription>{t("Books and employee access.")}</DialogDescription>
   <div className="manager-tabs">
    <button aria-pressed={tab==="books"} disabled={busy} onClick={()=>setTab("books")}><BookOpen size={18}/> {t("Book catalog")}</button>
    <button aria-pressed={tab==="employees"} disabled={busy} onClick={()=>setTab("employees")}><Users size={18}/> {t("Employees")}</button>
    <button aria-pressed={tab==="home"} disabled={busy} onClick={()=>setTab("home")}><House size={18}/> {t("Home page")}{editor.dirty&&<span className="cms-dot" aria-label={t("unsaved changes")}/>}</button>
    <button aria-pressed={tab==="collections"} disabled={busy} onClick={()=>setTab("collections")}><FolderTree size={18}/> {t("Collections")}</button>
    <button aria-pressed={tab==="lending"} disabled={busy} onClick={()=>setTab("lending")}><ArrowLeftRight size={18}/> {t("Lending")}</button>
    <button aria-pressed={tab==="paths"} disabled={busy} onClick={()=>setTab("paths")}><Route size={18}/> {t("Learning paths")}</button>
    <button aria-pressed={tab==="feedback"} disabled={busy} onClick={()=>setTab("feedback")}><MessageSquareText size={18}/> {t("Feedback")}</button>
    <button aria-pressed={tab==="insights"} disabled={busy} onClick={()=>setTab("insights")}><ChartColumn size={18}/> {t("Insights")}</button>
    <button aria-pressed={tab==="activity"} disabled={busy} onClick={()=>setTab("activity")}><History size={18}/> {t("Activity log")}</button>
    <button className="toolbar-button" disabled={loading||busy} onClick={()=>void refresh()}><RefreshCw size={16}/> {t("Refresh")}</button>
   </div>
   {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
   {coverProgress&&<div className="catalog-operation" role="status"><LoaderCircle size={18} className="reader-spinner"/> {t("Creating covers · {done} of {total}",{done:coverProgress.completed,total:coverProgress.total})}<progress value={coverProgress.completed} max={coverProgress.total} aria-label={t("Covers created")}/></div>}
   {bulkProgress&&<div className="catalog-operation" role="status"><LoaderCircle size={18} className="reader-spinner"/> {t("Updating books · {done} of {total}",{done:bulkProgress.completed,total:bulkProgress.total})}<progress value={bulkProgress.completed} max={bulkProgress.total} aria-label={t("Selected books updated")}/></div>}
   {loading?<div className="manager-loading" role="status"><LoaderCircle className="reader-spinner"/> {t("Loading library records…")}</div>:tab==="books"?<>
    <div className="catalog-overview" aria-label={t("Catalog overview")}><div><strong>{books.length}</strong><span>{t("Total books")}</span></div><div><strong>{books.filter(book=>book.active!==false).length}</strong><span>{t("Available")}</span></div><div><strong>{books.filter(book=>book.active===false).length}</strong><span>{t("Archived")}</span></div><div><strong>{collections.length}</strong><span>{t("Collections")}</span></div></div>
    {storage&&<div className="catalog-storage"><div><strong>{t("Library file storage")}</strong><span>{t("{used} of {limit} used · {free} available",{used:storageSize(storage.usedBytes),limit:storageSize(storage.limitBytes),free:storageSize(storage.limitBytes-storage.usedBytes)})}</span></div><progress value={Math.min(storage.usedBytes,storage.limitBytes)} max={storage.limitBytes||1} aria-label={t("Library file storage used")}/></div>}
    <section className="bulk-panel">
     <div><h3>{t("Add books in a batch.")}</h3><p>{t("Select or drop up to 100 {formats} files. Each book can be up to {size}.",{formats:limits.convertsMobi?t("PDF, EPUB or MOBI"):t("PDF/EPUB"),size:fileSizeLimit(limits)})}{limits.convertsMobi?" "+t("MOBI and Kindle books are converted to EPUB."):""} {t("Matching files are skipped automatically.")}</p></div>
     <fieldset disabled={busy} className="catalog-fieldset"><div className="bulk-defaults"><label>{t("Collection")}<input value={category} onChange={event=>setCategory(event.target.value)} maxLength={80}/></label><label>{t("Author / publisher")}<input value={author} onChange={event=>setAuthor(event.target.value)} maxLength={200}/></label><label>{t("Book language")}<select value={language} onChange={event=>setLanguage(event.target.value)}>{Object.entries(languageNames).map(([code,name])=><option value={code} key={code}>{name}</option>)}</select></label></div>
      <div className="upload-rights"><label>{t("Licence or source")}<input value={licence} onChange={event=>setLicence(event.target.value)} maxLength={500} placeholder={t("For example: 50-user licence from the publisher, invoice 1234; or Toyota training material")}/></label><label className="upload-rights-check"><input type="checkbox" checked={rightsConfirmed} onChange={event=>setRightsConfirmed(event.target.checked)}/><span>{t("Toyota may share these books with all its employees: it owns them, has a licence that allows this, or they are out of copyright in India.")}</span></label></div>
      <label className="bulk-drop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();chooseFiles(Array.from(event.dataTransfer.files));}}><Upload size={26}/><strong>{t("Drop books here or choose files")}</strong><span>{limits.convertsMobi?t("PDF, EPUB & MOBI"):t("PDF & EPUB")} · {t("multiple files supported")}</span><input ref={bookInput} type="file" multiple accept={limits.convertsMobi?".pdf,.epub,.mobi,.azw,.azw3":".pdf,.epub"} aria-label={t("Choose books for bulk upload")} onChange={event=>chooseFiles(Array.from(event.target.files||[]))}/></label>
     </fieldset>
     {!!items.length&&<>
      <div className="batch-upload-summary"><p role="status">{uploading?t("Uploading your batch…"):t("{ready} ready in the library · {failed} need attention · {waiting} waiting",{ready:successfulUploads,failed:items.filter(item=>item.state==="error").length,waiting:items.filter(item=>item.state==="waiting").length})}</p><progress value={processedUploads} max={items.length} aria-label={t("Files processed")}/><span>{t("{done} of {total} processed",{done:processedUploads,total:items.length})}</span></div>
      <div className="upload-list" aria-label={t("Batch upload results")}>{items.map((item,index)=><div key={`${item.file.name}-${index}`}><FileText size={17}/><span>{item.file.name}<small>{(item.file.size/1024/1024).toFixed(1)} {t("MB")}</small></span><span className={"upload-status "+item.state}>{item.state==="uploading"?<LoaderCircle size={15} className="reader-spinner"/>:item.state==="done"?<Check size={15}/>:null}{t(item.status)}</span>{item.state!=="done"&&<button className="icon-button upload-remove" disabled={busy} aria-label={t("Remove {name} from this batch",{name:item.file.name})} onClick={()=>setItems(list=>list.filter((_,i)=>i!==index))}><X size={17}/></button>}</div>)}</div>
      <div className="bulk-actions"><span>{t("Completed files are skipped when you retry.")}</span>{uploading?<button className="toolbar-button" onClick={()=>uploadController.current?.abort()}>{t("Cancel remaining uploads")}</button>:<div className="upload-batch-actions"><button className="toolbar-button" disabled={busy} onClick={clearUploads}>{t("Clear batch")}</button><button className="primary-button" disabled={busy||!retryableUploads||!category.trim()||!author.trim()||!rightsConfirmed} onClick={()=>void upload()}><Upload size={17}/> {items.some(item=>item.state==="error")?t("Upload / retry"):t("Upload")} {retryableUploads} books</button></div>}</div>
     </>}
    </section>
    <div className="manager-section-title catalog-section-heading"><div><h3>{t("Manage the catalog")}</h3><p>{t("{shown} of {total} books match.",{shown:filteredBooks.length,total:books.length})}</p></div><div className="catalog-heading-buttons">{missingCovers.length>0&&<button className="toolbar-button" disabled={busy||loading||!catalogReady} onClick={()=>void createMissingCovers()}><ImagePlus size={17}/> {tn(missingCovers.length,"Create {count} missing cover","Create {count} missing covers")}</button>}<button className="toolbar-button" disabled={busy||loading||!catalogReady||!filteredBooks.length} onClick={exportCatalog}><Download size={17}/> {t("Export all {count} results CSV",{count:filteredBooks.length})}</button></div></div>
    {!catalogReady&&<p className="catalog-stale">{t("These are the last loaded records. Refresh successfully before exporting the catalog.")}</p>}
    <fieldset disabled={busy} className="catalog-fieldset"><div className="manager-catalog-tools catalog-control-grid">
     <label className="catalog-admin-search">{t("Search catalog")}<input aria-label={t("Search administration catalog")} placeholder={t("Title, author or description…")} value={bookQuery} onChange={event=>changeBookFilter(setBookQuery,event.target.value)}/></label>
     <label>{t("Availability")}<select aria-label={t("Filter book availability")} value={bookStatus} onChange={event=>changeBookFilter(setBookStatus,event.target.value)}><option value="all">{t("All statuses")}</option><option value="active">{t("Available books")}</option><option value="archived">{t("Archived books")}</option></select></label>
     <label>{t("Collection")}<select aria-label={t("Filter catalog collection")} value={bookCollection} onChange={event=>changeBookFilter(setBookCollection,event.target.value)}><option value="">{t("All collections")}</option>{collections.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
     <label>{t("Format")}<select aria-label={t("Filter catalog format")} value={bookFormat} onChange={event=>changeBookFilter(setBookFormat,event.target.value)}><option value="all">{t("All formats")}</option><option value="pdf">{t("PDF")}</option><option value="epub">{t("EPUB")}</option></select></label>
     <label>{t("Language")}<select aria-label={t("Filter catalog language")} value={bookLanguage} onChange={event=>changeBookFilter(setBookLanguage,event.target.value)}><option value="">{t("All languages")}</option>{languages.map(value=><option key={value} value={value}>{languageNames[value]||value}</option>)}</select></label>
     <label>{t("Metadata quality")}<select aria-label={t("Filter catalog metadata quality")} value={bookQuality} onChange={event=>changeBookFilter(setBookQuality,event.target.value)}><option value="all">{t("All book details")}</option><option value="needs-review">{t("Needs review")}</option><option value="missing-description">{t("Missing description")}</option><option value="unclassified">{t("Unclassified collection")}</option></select></label>
     <label>{t("Sort by")}<select aria-label={t("Sort administration catalog")} value={bookSort} onChange={event=>changeBookFilter(setBookSort,event.target.value)}><option value="title">{t("Title A–Z")}</option><option value="newest">{t("Recently added")}</option><option value="readers">{t("Most readers")}</option><option value="collection">{t("Collection")}</option></select></label>
    </div></fieldset>
    <div className="catalog-results-toolbar"><span>{selected.length?t("{here} selected on this page · {other} on other pages · {outside} outside these filters",{here:visibleSelected,other:resultSelected-visibleSelected,outside:selected.length-resultSelected})+(selected.length>=100?" · "+t("100-book limit reached"):""):t("Select up to 100 books for a batch update.")}</span><div>{!!visibleSelected&&<button className="toolbar-button" disabled={busy} onClick={()=>setSelected(ids=>selectVisibleBooks(ids,visibleIds,false))}>{t("Deselect this page")}</button>}{hasFilters&&<button className="toolbar-button" disabled={busy} onClick={clearFilters}><X size={16}/> {t("Clear filters")}</button>}</div></div>
    {!!selected.length&&<div className="bulk-book-controls catalog-bulk-panel">
     <div className="catalog-selection-heading"><strong>{tn(selected.length,"{count} book selected","{count} books selected")}</strong><button className="toolbar-button" disabled={busy} onClick={()=>setSelected([])}>{t("Clear selection")}</button></div>
     <p>{t("Changes apply to every selected book, including books on other pages and outside the current filters. Leave a field blank to preserve its value.")}</p>
     <fieldset disabled={busy} className="catalog-fieldset"><div className="catalog-bulk-fields"><label>{t("New collection")}<input aria-label={t("New collection for selected books")} placeholder={t("Keep existing collection")} value={bulkCategory} onChange={event=>setBulkCategory(event.target.value)} maxLength={80}/></label><label>{t("New author / publisher")}<input aria-label={t("New author for selected books")} placeholder={t("Keep existing author")} value={bulkAuthor} onChange={event=>setBulkAuthor(event.target.value)} maxLength={200}/></label><label>{t("New book language")}<select aria-label={t("New language for selected books")} value={bulkLanguage} onChange={event=>setBulkLanguage(event.target.value)}><option value="">{t("Keep existing language")}</option>{languages.map(value=><option key={value} value={value}>{languageNames[value]||value}</option>)}</select></label><label>{t("New series")}<input aria-label={t("New series for selected books")} placeholder={t("Keep existing series")} value={bulkSeries} onChange={event=>setBulkSeries(event.target.value)} maxLength={120}/></label><label>{t("Add tags")}<input aria-label={t("Tags to add to selected books")} placeholder={t("For example: lean, safety")} value={bulkTags} onChange={event=>setBulkTags(event.target.value)} maxLength={400}/></label></div></fieldset>
     <div className="catalog-bulk-actions"><button className="toolbar-button" disabled={busy||!metadataChanges} onClick={()=>void bulkChange(applyMetadata)}><SlidersHorizontal size={16}/> {t("Apply metadata")}</button><button className="toolbar-button" disabled={busy} onClick={()=>void bulkChange({active:false})}>{t("Archive selected")}</button><button className="toolbar-button" disabled={busy} onClick={()=>void bulkChange({active:true})}>{t("Restore selected")}</button></div>
    </div>}
    <RecordPagination label={t("Books")} {...bookPage} onPage={page=>setBookPagination({key:bookPageKey,page})} onSize={size=>{setBookPageSize(size);setBookPagination({key:"",page:1});}} disabled={busy}/>
    <div className="manager-table-wrap"><table><thead><tr><th><label className="table-selection catalog-page-selection"><input ref={selectAllInput} type="checkbox" aria-label={t("Select books on this page only, keeping other selections, up to 100 total")} checked={allVisibleSelected} disabled={busy||!visibleIds.length||selected.length>=100&&!allVisibleSelected} onChange={event=>{const checked=event.target.checked;setSelected(ids=>selectVisibleBooks(ids,visibleIds,checked));}}/><span>{t("This page")}</span></label></th><th>{t("Book")}</th><th>{t("Collection")}</th><th>{t("Readers")}</th><th>{t("Status")}</th><th>{t("Action")}</th></tr></thead><tbody>{bookPage.items.map(book=><tr key={book.id}><td><label className="table-selection"><input type="checkbox" aria-label={t("Select {title}",{title:book.title})} checked={selected.includes(book.id)} disabled={busy||selected.length>=100&&!selected.includes(book.id)} onChange={event=>{const checked=event.target.checked;setSelected(ids=>selectVisibleBooks(ids,[book.id],checked));}}/></label></td><td><div className="manager-book-cell">{book.cover?<img src={book.cover} alt="" loading="lazy"/>:<span className="manager-cover-placeholder" aria-hidden="true"><BookOpen size={15}/></span>}<div><strong>{book.title}</strong><small>{book.author} · {book.format.toUpperCase()} · {languageNames[book.language]||book.language}</small></div></div></td><td>{book.category}</td><td>{usage[book.id]||0}</td><td><span className={book.active!==false?"status-active":"status-archived"}>{book.active!==false?t("Available"):t("Archived")}</span></td><td><button className="toolbar-button" disabled={busy} onClick={()=>{setError("");setEdit({...book});}}>{t("Edit details")}</button></td></tr>)}</tbody></table>
     {!filteredBooks.length&&<div className="catalog-filter-empty"><BookOpen size={26}/><h4>{!catalogReady?t("Catalog unavailable"):books.length?t("No books match these filters"):t("Your collection is ready to grow")}</h4><p>{!catalogReady?t("Refresh to load the latest catalog."):books.length?t("Try another title, collection, format, language or metadata filter. Your selected books are kept."):t("Add PDF and EPUB books using the batch uploader above.")}</p>{hasFilters&&<button className="toolbar-button" disabled={busy} onClick={clearFilters}>{t("Clear filters")}</button>}</div>}
    </div>
   </>:tab==="home"?<HomePanel editor={editor} books={books}/>:tab==="collections"?<CollectionsPanel editor={editor} books={books} onRenamed={()=>{void refresh(true);void refreshLibrary();}}/>:tab==="lending"?<LendingPanel books={books} onChanged={()=>{void refresh(true);void refreshLibrary();}}/>:tab==="paths"?<PathsPanel books={books} onChanged={()=>void refreshLibrary()}/>:tab==="feedback"?<FeedbackPanel books={books}/>:tab==="insights"?<InsightsPanel/>:tab==="activity"?<ActivityPanel/>:<>
    <section className="employee-create"><div><h3>{t("Add employee access")}</h3><p>{t("Provide the employee’s ID and an initial PIN or passphrase. They can change their PIN after signing in.")}</p></div><form onSubmit={event=>{event.preventDefault();void addEmployees([{employeeId,name,pin,role}]);}}><label>{t("Employee ID")}<input value={employeeId} onChange={event=>setEmployeeId(event.target.value)} required maxLength={40} disabled={busy}/></label><label>{t("Full name")}<input value={name} onChange={event=>setName(event.target.value)} required maxLength={100} disabled={busy}/></label><label>{t("Initial PIN")}<input type="password" autoComplete="new-password" value={pin} onChange={event=>setPin(event.target.value)} required minLength={6} maxLength={128} disabled={busy}/></label><label>{t("Access role")}<select value={role} onChange={event=>setRole(event.target.value)} disabled={busy}><option value="employee">{t("Employee")}</option><option value="admin">{t("Library administrator")}</option></select></label><button className="primary-button" disabled={busy}><Plus size={17}/> {t("Add employee")}</button></form></section>
    <section className="employee-import"><div><h3>{t("Import an employee list")}</h3><p>{t("CSV columns:")} <code>employeeId,name,pin</code> {t("and optional")} <code>role</code>{t(". Import up to 200 accounts. Existing IDs keep their credentials.")}</p></div><label className="csv-picker">{t("Choose employee CSV")}<input ref={importInput} type="file" accept=".csv,text/csv" disabled={busy} onChange={event=>void importEmployees(event.target.files?.[0])}/></label>{!!batch.length&&<div className="batch-preview"><p>{tn(batch.length,"{count} employee ready:","{count} employees ready:")} {batch.slice(0,5).map(employee=>`${employee.employeeId} (${employee.name})`).join(", ")}{batch.length>5?"…":""}</p><button className="primary-button" disabled={busy} onClick={()=>void addEmployees(batch)}>{tn(batch.length,"Add {count} employee","Add {count} employees")}</button><button className="toolbar-button" onClick={()=>{setBatch([]);importSequence.current++;if(importInput.current)importInput.current.value="";}} disabled={busy}>{t("Clear list")}</button></div>}{!!results.length&&<div className="employee-import-results" role="status">{results.map((result,index)=><p key={index} className={result.ok?"import-success":"import-error"}>{result.employeeId}: {result.ok?t("Account created"):result.error}</p>)}</div>}</section>
    <div className="manager-section-title"><h3>{t("Employee directory")}</h3><p>{t("{shown} of {total} accounts match · {active} active · {paused} paused.",{shown:filteredEmployees.length,total:employees.length,active:employees.filter(employee=>employee.active).length,paused:employees.filter(employee=>!employee.active).length})} {t("Pause access or reset a PIN; reading records are preserved.")}</p></div>
    {!catalogReady&&<p className="catalog-stale">{t("These are the last loaded directory records. Refresh to load current employee access.")}</p>}
    <fieldset disabled={busy} className="catalog-fieldset"><div className="manager-directory-tools">
     <label>{t("Search employees")}<input aria-label={t("Search employee directory")} placeholder={t("Employee name or ID…")} value={employeeQuery} onChange={event=>changeEmployeeFilter(setEmployeeQuery,event.target.value)}/></label>
     <label>{t("Role")}<select aria-label={t("Filter employee role")} value={employeeRole} onChange={event=>changeEmployeeFilter(setEmployeeRole,event.target.value)}><option value="all">{t("All roles")}</option><option value="employee">{t("Employees")}</option><option value="admin">{t("Administrators")}</option></select></label>
     <label>{t("Access")}<select aria-label={t("Filter employee access")} value={employeeStatus} onChange={event=>changeEmployeeFilter(setEmployeeStatus,event.target.value)}><option value="all">{t("All access states")}</option><option value="active">{t("Active accounts")}</option><option value="paused">{t("Paused accounts")}</option></select></label>
    </div></fieldset>
    {hasEmployeeFilters&&<div className="directory-clear-filters"><button className="toolbar-button" disabled={busy} onClick={clearEmployeeFilters}><X size={16}/> {t("Clear employee filters")}</button></div>}
    <RecordPagination label={t("Employees")} {...employeePage} onPage={page=>setEmployeePagination({key:employeePageKey,page})} onSize={size=>{setEmployeePageSize(size);setEmployeePagination({key:"",page:1});}} disabled={busy}/><div className="manager-table-wrap"><table><thead><tr><th>{t("Employee")}</th><th>{t("ID")}</th><th>{t("Role")}</th><th>{t("Status")}</th><th>{t("Action")}</th></tr></thead><tbody>{employeePage.items.map(employee=><tr key={employee.id}><td><strong>{employee.name}</strong></td><td>{employee.employeeId}</td><td>{employee.role==="admin"?t("Administrator"):t("Employee")}</td><td><span className={employee.active?"status-active":"status-archived"}>{employee.active?t("Active"):t("Paused")}</span></td><td>{employee.id===library.user?.id?<span className="directory-self">{t("Your account")}</span>:<button className="toolbar-button" disabled={busy} onClick={()=>{setError("");setReplacement("");setAccount({...employee});}}>{t("Manage access")}</button>}</td></tr>)}</tbody></table>{!filteredEmployees.length&&<div className="catalog-filter-empty"><Users size={26}/><h4>{!catalogReady?t("Directory unavailable"):employees.length?t("No employees match these filters"):t("No employee accounts yet")}</h4><p>{!catalogReady?t("Refresh to load the latest employee directory."):employees.length?t("Search by an employee name or ID, or change the role and access filters."):t("Create an account or import an employee CSV above.")}</p>{hasEmployeeFilters&&<button className="toolbar-button" disabled={busy} onClick={clearEmployeeFilters}>{t("Clear employee filters")}</button>}</div>}</div>
   </>}
   <Dialog open={!!edit} onOpenChange={open=>{if(!open&&!operation.current){setEdit(null);setCoverNotice("");}}}><DialogContent className="library-edit" onEscapeKeyDown={event=>{if(operation.current)event.preventDefault();}} onPointerDownOutside={event=>{if(operation.current)event.preventDefault();}}><DialogTitle>{t("Edit book details")}</DialogTitle><DialogDescription>{t("Organize how this book appears in the employee library.")}</DialogDescription>{edit&&<section className="cover-editor" aria-label={t("Cover")}>
    {edit.cover?<img src={edit.cover} alt={t("Cover of {title}",{title:edit.title})}/>:<span className="cover-editor-placeholder" aria-hidden="true"><ImagePlus size={22}/></span>}
    <div><h3>{t("Cover")}</h3><p>{edit.cover?t("Replace it with a JPEG, PNG or WebP image, or remove it to show the designed placeholder."):t("This book shows the designed placeholder. Add a JPEG, PNG or WebP image.")}</p>
     <div className="cover-editor-actions">
      <label className={"toolbar-button"+(busy?" is-disabled":"")}><Upload size={15}/> {edit.cover?t("Replace image"):t("Upload image")}<input ref={coverInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)void changeCover("image",file);}}/></label>
      {edit.format!=="print"&&!edit.builtIn&&<button type="button" className="toolbar-button" disabled={busy} onClick={()=>void changeCover("book")}><BookOpen size={15}/> {t("Use the book’s own")}</button>}
      {edit.cover&&<button type="button" className="toolbar-button" disabled={busy} onClick={()=>void changeCover("remove")}><X size={15}/> {t("Remove")}</button>}
     </div>
     {coverNotice&&<p className="cover-editor-notice" role="status">{t(coverNotice)}</p>}
    </div>
   </section>}{edit&&<form onSubmit={saveBook}><fieldset disabled={busy} className="catalog-edit-fields"><label>{t("Title")}<input value={edit.title} onChange={event=>setEdit({...edit,title:event.target.value})} required maxLength={200}/></label><label>{t("Author")}<input value={edit.author} onChange={event=>setEdit({...edit,author:event.target.value})} required maxLength={200}/></label><label>{t("Collection")}<input value={edit.category||""} onChange={event=>setEdit({...edit,category:event.target.value})} required maxLength={80}/></label><label>{t("Description")}<textarea value={edit.description||""} onChange={event=>setEdit({...edit,description:event.target.value})} maxLength={3000}/></label><label>{t("Licence or source")}<textarea value={edit.licence||""} onChange={event=>setEdit({...edit,licence:event.target.value})} maxLength={500} rows={2}/></label><div className="catalog-edit-series"><label>{t("Series")}<input value={edit.series||""} onChange={event=>setEdit({...edit,series:event.target.value})} maxLength={120} placeholder={t("Optional")}/></label><label>{t("Number in series")}<input type="number" min={0} max={9999} step={0.5} value={edit.seriesIndex??""} onChange={event=>setEdit({...edit,seriesIndex:event.target.value===""?undefined:Number(event.target.value)})} disabled={!edit.series?.trim()}/></label></div><label>{t("Tags")}<input key={edit.id} defaultValue={(edit.tags||[]).join(", ")} onChange={event=>setEdit({...edit,tags:splitTags(event.target.value)})} maxLength={400} placeholder={t("Separate tags with commas, for example: lean, safety")}/></label><label>{t("Language code")}<input value={edit.language} onChange={event=>setEdit({...edit,language:event.target.value})} required maxLength={30}/></label><label className="checkbox-label"><input type="checkbox" checked={edit.active!==false} onChange={event=>setEdit({...edit,active:event.target.checked})}/> {t("Available to employees")}</label></fieldset><p>{t("Uncheck to archive this book. Its file and all saved reading records remain in the library.")}</p>{error&&<p className="library-alert" role="alert">{t(error)}</p>}<button className="primary-button" disabled={busy}>{saving?t("Saving…"):t("Save book details")}</button></form>}</DialogContent></Dialog>
   <Dialog open={!!account} onOpenChange={open=>{if(!open&&!operation.current)setAccount(null);}}><DialogContent className="library-edit" onEscapeKeyDown={event=>{if(operation.current)event.preventDefault();}} onPointerDownOutside={event=>{if(operation.current)event.preventDefault();}}><DialogTitle>{t("Manage employee access")}</DialogTitle><DialogDescription>{account?.name} · {account?.employeeId}</DialogDescription>{account&&<form onSubmit={saveAccount}><fieldset disabled={busy} className="catalog-edit-fields"><label>{t("New PIN or passphrase")}<input type="password" autoComplete="new-password" value={replacement} onChange={event=>setReplacement(event.target.value)} minLength={6} maxLength={128}/></label><p>{t("Leave empty to keep the current PIN. A reset ends existing sessions.")}</p><label className="checkbox-label"><input type="checkbox" checked={account.active} onChange={event=>setAccount({...account,active:event.target.checked})}/> {t("Employee access is active")}</label></fieldset>{error&&<p className="library-alert" role="alert">{t(error)}</p>}<button className="primary-button" disabled={busy}>{saving?t("Saving…"):t("Save access")}</button></form>}</DialogContent></Dialog>
  </DialogContent>
 </Dialog>;
}
