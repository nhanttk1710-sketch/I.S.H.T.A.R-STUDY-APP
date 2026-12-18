import type { AppData, Resource, Session } from "./types";
import { isStudyData } from "@/lib/study-data";
export { isStudyData } from "@/lib/study-data";
export const STUDY_DATA_KEY = "ishtar-study-data-v2";
export const EMPTY_STUDY_DATA: AppData = { name:"", avatar:"", subjects:[], dailyGoal:0, tasks:[], grades:[], sessions:[], resources:[], words:[], goals:[], deadlines:[], events:[] };
export function normalizeStudyData(d:Partial<AppData>):AppData{
 const deadlines=d.deadlines||[];
 return {...EMPTY_STUDY_DATA,...d,tasks:[...(d.tasks||[]),...deadlines.filter((x:any)=>!x.taskId).map((x:any)=>({id:x.id,title:x.title,subject:"Khác",due:x.date,done:Boolean(x.done)}))],deadlines:[],events:d.events||[],grades:d.grades||[],sessions:(d.sessions||[]).map((s:Session)=>({...s,day:s.day===0?7:s.day})),resources:(d.resources||[]).map((r:Resource)=>({...r,isStarred:Boolean(r.isStarred)})),words:d.words||[],goals:d.goals||[]};
}
export function preserveCorruptData(key:string,raw:string){
 const corruptKey=key+"-corrupt-backup";
 if(localStorage.getItem(corruptKey))return true;
 localStorage.setItem(corruptKey,raw);
 return localStorage.getItem(corruptKey)===raw;
}
export function readStudyData():Partial<AppData>|null{
 try{const raw=localStorage.getItem(STUDY_DATA_KEY);if(!raw)return null;const parsed:unknown=JSON.parse(raw);return isStudyData(parsed)?parsed:null}catch{return null}
}
export type StudyWriteResult="saved"|"saved-without-backup"|"failed";
export function writeStudyData(data:AppData):StudyWriteResult{
 try{
  const previous=localStorage.getItem(STUDY_DATA_KEY);let backupFailed=false;
  if(previous){let parsed:unknown=null;try{parsed=JSON.parse(previous)}catch{}
   if(isStudyData(parsed)){try{localStorage.setItem(STUDY_DATA_KEY+"-backup",previous)}catch{backupFailed=true}}
  }
  localStorage.setItem(STUDY_DATA_KEY,JSON.stringify(data));
  return backupFailed?"saved-without-backup":"saved";
 }catch{return "failed"}
}
export function updateStudyData(patch:Partial<AppData>):StudyWriteResult{
 try{
  const raw=localStorage.getItem(STUDY_DATA_KEY);let current:AppData=EMPTY_STUDY_DATA;
  if(raw){const parsed:unknown=JSON.parse(raw);if(!isStudyData(parsed))return "failed";current=normalizeStudyData(parsed)}
  return writeStudyData({...current,...patch});
 }catch{return "failed"}
}
