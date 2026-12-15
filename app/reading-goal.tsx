"use client";
// A yearly reading goal, like a reading challenge: how many books the employee means to finish this year.
import {useMemo,useState} from "react";
import {LoaderCircle,Target,Trophy} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {MAX_GOAL,finishedIn,goalProgress} from "@/lib/feedback.mjs";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";

import {useT} from "./i18n";
export function GoalChip({library}:{library:EmployeeLibrary}){
 const {t}=useT();
 const [open,setOpen]=useState(false),year=new Date().getFullYear();
 const finished=useMemo(()=>finishedIn(library.records,year),[library.records,year]);
 const progress=goalProgress(library.goal,finished);
 return <>
  <button className={"shelf-goal-chip"+(progress?.done?" is-done":"")} onClick={()=>setOpen(true)}>
   {progress?<>{progress.done?<Trophy size={16}/>:<Target size={16}/>}<span>{t("{finished} of {goal} books in {year}",{finished:progress.finished,goal:progress.goal,year:String(year)})}</span><span className="goal-meter" aria-hidden="true"><span style={{width:progress.percent+"%"}}/></span></>:<><Target size={16}/><span>{t("Set a reading goal")}</span></>}
  </button>
  {open&&<GoalDialog library={library} year={year} finished={finished} onClose={()=>setOpen(false)}/>}
 </>;
}

function GoalDialog({library,year,finished,onClose}:{library:EmployeeLibrary;year:number;finished:number;onClose:()=>void}){
 const {t,tn}=useT();
 const [value,setValue]=useState(String(library.goal||12)),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const progress=goalProgress(library.goal,finished);
 async function save(books:number){setBusy(true);setError("");try{await library.saveGoal(books);onClose();}catch(cause){setError(cause instanceof Error?cause.message:"Your goal could not be saved. Try again.");}finally{setBusy(false);}}
 const pace=progress?progress.done?t("You’ve reached your goal. Well done!"):progress.ahead>0?tn(progress.ahead,"You’re {count} book ahead of schedule.","You’re {count} books ahead of schedule."):progress.ahead<0?tn(-progress.ahead,"You’re {count} book behind schedule. There’s still time.","You’re {count} books behind schedule. There’s still time."):t("You’re right on schedule."):"";
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
  <DialogContent className="goal-dialog">
   <DialogTitle>{t("Your {year} reading goal",{year:String(year)})}</DialogTitle>
   <DialogDescription>{t("Choose how many books you’d like to finish this year. Books count when you mark them completed.")}</DialogDescription>
   {progress&&<div className="goal-summary"><strong>{t("{finished} of {goal}",{finished:progress.finished,goal:progress.goal})}</strong><div className="goal-meter is-large" aria-hidden="true"><span style={{width:progress.percent+"%"}}/></div><p>{pace}</p></div>}
   {!progress&&finished>0&&<p className="goal-summary">{tn(finished,"You’ve finished {count} book so far this year.","You’ve finished {count} books so far this year.")}</p>}
   <form className="goal-form" onSubmit={event=>{event.preventDefault();void save(Number(value));}}>
    <label>{t("Books to finish in {year}",{year:String(year)})}<input type="number" min={1} max={MAX_GOAL} required value={value} onChange={event=>setValue(event.target.value)} disabled={busy}/></label>
    <button className="primary-button" disabled={busy||!Number(value)}>{busy&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Save goal")}</button>
    {library.goal&&<button type="button" className="toolbar-button" disabled={busy} onClick={()=>void save(0)}>{t("Remove goal")}</button>}
   </form>
   {error&&<p className="library-alert" role="alert">{t(error)}</p>}
  </DialogContent>
 </Dialog>;
}
