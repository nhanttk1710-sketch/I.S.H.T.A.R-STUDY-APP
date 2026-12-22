"use client";
import {useEffect,useMemo,useState,useRef} from "react";
import {BookOpen,CalendarDays,CheckCircle2,Circle,Clock3,Flame,Plus,Trash2,Play,Pause,RotateCcw,Target,Edit3,ExternalLink,Star,Sparkles,Settings,Sun,Moon,Image as ImageIcon,UserRound,LogOut,Camera,X,FolderOpen} from "lucide-react";
import {CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import type {AppData,Goal,TabId,Task,Session,Resource,Word} from "./types";
import ImportantEventsCalendar from "./ImportantEventsCalendar";
import VocabularyVault from "./VocabularyVault";
import DataBackup from "./DataBackup";
import LearningArchive from "./LearningArchive";
import { readLegacyMusicPlaylists } from "./MusicPlaylist";
import { appendLearningEvent } from "./learningArchiveStorage";
import { EMPTY_STUDY_DATA as blank, normalizeStudyData } from "./studyStorage";
import { isCloudStudyData, type MusicPlaylist as Playlist } from "@/lib/study-data";

const days=["Thứ 2","Thứ 3","Thứ 4","Thứ 5","Thứ 6","Thứ 7","Chủ nhật"];
const uid=()=>Math.random().toString(36).slice(2,10);
const input="w-full rounded-2xl bg-stone-50 px-4 py-3 text-sm outline-none ring-1 ring-stone-100 focus:ring-2 focus:ring-sky-200";
const examScales:Record<string,{min:number;max:number;step:number;defaultTarget:string;placeholder:string;ticks:number[]}>= {
 IELTS:{min:0,max:9,step:0.5,defaultTarget:"7.0",placeholder:"Mục tiêu IELTS (0–9)",ticks:[0,1,2,3,4,5,6,7,8,9]},
 SAT:{min:400,max:1600,step:10,defaultTarget:"1400",placeholder:"Mục tiêu SAT (400–1600)",ticks:[400,500,600,700,800,900,1000,1100,1200,1300,1400,1500,1600]},
 JLPT:{min:0,max:180,step:1,defaultTarget:"N2",placeholder:"Tổng điểm JLPT (0–180)",ticks:[0,30,60,90,120,150,180]},
 TOEIC:{min:10,max:990,step:5,defaultTarget:"850",placeholder:"Mục tiêu TOEIC (10–990)",ticks:[10,200,400,600,800,990]}
};
const isValidExamScore=(exam:string,value:number)=>{const scale=examScales[exam];if(!scale||!Number.isFinite(value)||value<scale.min||value>scale.max)return false;const steps=(value-scale.min)/scale.step;return Math.abs(steps-Math.round(steps))<1e-8;};
type PomodoroHistoryEntry={id:string;startedAt:number;durationSeconds:number;subject:string};
function Card({children,className=""}:{children:React.ReactNode;className?:string}){return <section className={"rounded-3xl bg-white p-5 shadow-sm sm:p-6 "+className}>{children}</section>}
function Heading({title,desc}:{title:string;desc:string}){return <div className="mb-3"><h1 className="text-2xl font-bold text-stone-800 sm:text-3xl">{title}</h1><p className="mt-2 text-sm text-stone-400">{desc}</p></div>}
function Empty({children}:{children:string}){return <p className="rounded-2xl bg-stone-50 p-6 text-center text-sm text-stone-400">{children}</p>}


export default function StudyTabs({tab,name,goal:dailyGoal,onToast,onNavigate,assistantEnabled,onAssistantChange,avatar,onNameChange,onAvatarChange,onAvatarDataChange,wallpaper,wallpaperOffsetY,onWallpaperOffsetYChange,onWallpaperChange,musicPlaylists,onMusicPlaylistsChange,onPlaylistCloudStatusChange}:{tab:TabId;name:string;goal:number;onToast:(s:string)=>void;onNavigate:(tab:TabId)=>void;assistantEnabled:boolean;onAssistantChange:(v:boolean)=>void;avatar:string;onNameChange:(v:string)=>void;onAvatarChange:(f?:File)=>void;onAvatarDataChange:(value:string)=>void;wallpaper:string;wallpaperOffsetY:number;onWallpaperOffsetYChange:(v:number)=>void;onWallpaperChange:(v:string)=>void;musicPlaylists:Playlist[];onMusicPlaylistsChange:(next:Playlist[]|((current:Playlist[])=>Playlist[]))=>void;onPlaylistCloudStatusChange:(ready:boolean,canEdit:boolean)=>void}){
 const [data,setData]=useState<AppData>(blank),[ready,setReady]=useState(false),[canPersist,setCanPersist]=useState(true);
 const [knownWords,setKnownWords]=useState<string[]>([]),[knownWordsReady,setKnownWordsReady]=useState(false),[dailySelections,setDailySelections]=useState<Record<string,string[]>>({}),[flashcardSessions,setFlashcardSessions]=useState<Record<string,unknown>>({}),[pomodoroHistory,setPomodoroHistory]=useState<PomodoroHistoryEntry[]>([]),[focusSessionsSinceLongBreak,setFocusSessionsSinceLongBreak]=useState(0);
 const cloudRevision=useRef(0),skipInitialCloudSave=useRef(true),needsPlaylistMigration=useRef(false),latestCloudData=useRef<{study:AppData;musicPlaylists:Playlist[];knownWordIds:string[];dailySelections:Record<string,string[]>;flashcardSessions:Record<string,unknown>;pomodoroHistory:PomodoroHistoryEntry[];pomodoroRounds:number}>({study:blank,musicPlaylists:[],knownWordIds:[],dailySelections:{},flashcardSessions:{},pomodoroHistory:[],pomodoroRounds:0}),saveQueue=useRef(Promise.resolve());
 const [theme,setTheme]=useState<"blue"|"dark">("blue");
 const [profileOpen,setProfileOpen]=useState(false),[profileName,setProfileName]=useState(name),[profileAvatarFile,setProfileAvatarFile]=useState<File|null>(null),[profileAvatarPreview,setProfileAvatarPreview]=useState(avatar); const wallpaperInputRef=useRef<HTMLInputElement>(null);
 const [gradeDraft,setGradeDraft]=useState({subject:"",weight:"1",score:""});
 const [gradeMode,setGradeMode]=useState<"ten"|"four">("ten");
 const [editingResource,setEditingResource]=useState("");
 useEffect(()=>{
  let active=true;
  (async()=>{
   try{
    const response=await fetch("/api/data",{cache:"no-store"});
    if(!response.ok)throw new Error("Không tải được dữ liệu cloud.");
    const result=await response.json() as {data?:unknown;revision?:unknown};
    if(!active)return;
    if(!isCloudStudyData(result.data)||!Number.isSafeInteger(result.revision)||Number(result.revision)<0)throw new Error("Dữ liệu cloud không đúng cấu trúc an toàn.");
    const cloudStudy=normalizeStudyData(result.data.study);
    const cloudKnown=result.data.knownWordIds;
    const cloudDaily=result.data.dailySelections;
    const cloudSessions=result.data.flashcardSessions;
    const cloudPomodoro=result.data.pomodoroHistory;
    const cloudRounds=result.data.pomodoroRounds;
    const revision=Number(result.revision);
    const cloudPlaylists=result.data.musicPlaylists;
    if(revision===0||cloudPlaylists===undefined){
     const legacy=readLegacyMusicPlaylists();
     onMusicPlaylistsChange(legacy.playlists);
     needsPlaylistMigration.current=legacy.playlists.length>0;
     if(legacy.warning)onToast(legacy.warning);
    }else onMusicPlaylistsChange(cloudPlaylists);
    cloudRevision.current=revision;
    setData(cloudStudy);setKnownWords(cloudKnown);setTheme(cloudStudy.theme==="dark"?"dark":"blue");
    if(cloudStudy.name)onNameChange(cloudStudy.name);onAvatarDataChange(cloudStudy.avatar||"");
    setDailySelections(cloudDaily);
    setFlashcardSessions(cloudSessions);
    setPomodoroHistory(cloudPomodoro);setFocusSessionsSinceLongBreak(cloudRounds);setRound(cloudRounds+1);
    latestCloudData.current={study:cloudStudy,musicPlaylists:cloudPlaylists??[],knownWordIds:cloudKnown,dailySelections:cloudDaily,flashcardSessions:cloudSessions,pomodoroHistory:cloudPomodoro,pomodoroRounds:cloudRounds};
    setCanPersist(true);
    onPlaylistCloudStatusChange(true,true);
   }catch{
    if(active){setCanPersist(false);onPlaylistCloudStatusChange(false,false);onToast("Không tải được dữ liệu tài khoản. Đang ở chế độ chỉ đọc để tránh ghi đè dữ liệu.");}
   }finally{if(active){setReady(true);setKnownWordsReady(true);}}
  })();
  return()=>{active=false};
 },[]);
 useEffect(()=>{
  if(!ready||!canPersist||!knownWordsReady)return;
  // Hydrating the cloud document changes React state, but is not a user edit.
  // Do not write it back: multiple open windows can otherwise race at the same revision.
  if(skipInitialCloudSave.current){skipInitialCloudSave.current=false;if(!needsPlaylistMigration.current)return;}
  const snapshot={study:{...data,avatar:"",theme},musicPlaylists,knownWordIds:knownWords,dailySelections,flashcardSessions,pomodoroHistory,pomodoroRounds:focusSessionsSinceLongBreak};
  latestCloudData.current=snapshot;
  const timer=window.setTimeout(()=>{
   saveQueue.current=saveQueue.current.then(async()=>{
    if(!canPersist)return;
    const payload=latestCloudData.current;
    try{
     const response=await fetch("/api/data",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({data:payload,expectedRevision:cloudRevision.current})});
     if(response.status===409){setCanPersist(false);onPlaylistCloudStatusChange(true,false);onToast("Bản cloud đã thay đổi sau khi trang này tải. Tạm dừng lưu để tránh ghi đè; hãy tải lại trang trước khi tiếp tục.");return;}
     if(!response.ok)throw new Error("cloud write failed");
     const result=await response.json() as {revision:number};cloudRevision.current=result.revision;needsPlaylistMigration.current=false;
    }catch{setCanPersist(false);onPlaylistCloudStatusChange(true,false);onToast("Không lưu được dữ liệu lên cloud. Đã tạm dừng chỉnh sửa để tránh mất thay đổi.");}
   });
  },700);
  return()=>window.clearTimeout(timer);
 },[data,theme,musicPlaylists,knownWords,dailySelections,flashcardSessions,pomodoroHistory,focusSessionsSinceLongBreak,ready,knownWordsReady,canPersist]);
 useEffect(()=>{document.documentElement.dataset.theme=theme==="dark"?"blue":theme;document.documentElement.classList.toggle("dark-theme",theme==="dark")},[theme]);
 const [taskTitle,setTaskTitle]=useState(""),[taskSubject,setTaskSubject]=useState(""),[taskDue,setTaskDue]=useState("");
 const [taskFilter,setTaskFilter]=useState<"all"|"pending"|"done"|"overdue">("all"),[taskEditId,setTaskEditId]=useState("");
 const [session,setSession]=useState<Session>({id:"",subject:"",day:1,start:"08:00",end:"09:00"}),[editSession,setEditSession]=useState("");
 const [resource,setResource]=useState<Resource>({id:"",title:"",url:""});
 const [goal,setGoal]=useState({exam:"IELTS",target:"7.0",examDate:"",score:""});
 const [word,setWord]=useState<Word>({id:"",term:"",meaning:""});
 const [seconds,setSeconds]=useState(1500),[mode,setMode]=useState<"study"|"shortBreak"|"longBreak">("study"),[running,setRunning]=useState(false),[round,setRound]=useState(1);
 const [pomodoroSubject,setPomodoroSubject]=useState(""),[pomodoroSubjectDraft,setPomodoroSubjectDraft]=useState("");
 const timerDeadline=useRef<number|null>(null),activeSessionStartedAt=useRef<number|null>(null);
 const [scoreEntry,setScoreEntry]=useState<Record<string,string>>({});
 const [flip,setFlip]=useState(false),[wordIndex,setWordIndex]=useState(0);
 const [today,setToday]=useState("");
 useEffect(()=>{const date=new Date();setToday(date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0"))},[]);
 const dailyWords=useMemo(()=>{
  if(!today||!knownWordsReady)return [];
  const byId=new Map(data.words.map(w=>[w.id,w]));
  let picked:Word[]=[];
  const saved=dailySelections[today];
  if(Array.isArray(saved))picked=saved.map(id=>byId.get(id)).filter((w):w is Word=>Boolean(w));
  // Giữ các từ đã chọn trong ngày; nếu từ bị xóa hoặc kho vừa được bổ sung,
  // chỉ bốc thêm ngẫu nhiên để đủ tối đa 20 từ, không giới hạn kích thước kho.
  if(picked.length<Math.min(20,data.words.length)){
    const chosen=new Set(picked.map(w=>w.id));
    const knownSet=new Set(knownWords);
    const unmastered=data.words.filter(w=>!chosen.has(w.id)&&!knownSet.has(w.id));
    const mastered=data.words.filter(w=>!chosen.has(w.id)&&knownSet.has(w.id));
    const pool=[...unmastered,...mastered];
    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]]=[pool[j],pool[i]];
    }
    picked=[...picked,...pool.slice(0,20-picked.length)];
  }
  return picked;
},[data.words,today,knownWords,knownWordsReady,dailySelections]);
 useEffect(()=>{if(!today||!knownWordsReady||!dailyWords.length)return;const ids=dailyWords.map(item=>item.id);if(JSON.stringify(dailySelections[today]||[])!==JSON.stringify(ids))setDailySelections(current=>({...current,[today]:ids}));},[today,knownWordsReady,dailyWords,dailySelections]);
 const addTask=(e:React.FormEvent)=>{e.preventDefault();const title=taskTitle.trim();if(!title)return;const subject=taskSubject.trim()||"Khác";if(taskEditId){setData(d=>({...d,tasks:d.tasks.map(t=>t.id===taskEditId?{...t,title,subject,due:taskDue}:t)}));onToast("Đã cập nhật bài tập.");}else{const id=uid();setData(d=>({...d,tasks:[...d.tasks,{id,title,subject,due:taskDue,done:false}]}));appendLearningEvent("task_created",{title,subject,due:taskDue},{entityId:id});onToast("Đã thêm bài tập.");}setTaskTitle("");setTaskSubject("");setTaskDue("");setTaskEditId("");};
 const ding=()=>{try{const Ctx=window.AudioContext||(window as any).webkitAudioContext;const ctx=new Ctx();[880,1175].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;g.gain.setValueAtTime(.0001,ctx.currentTime+i*.18);g.gain.exponentialRampToValueAtTime(.18,ctx.currentTime+i*.18+.02);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.18+.3);o.connect(g);g.connect(ctx.destination);o.start(ctx.currentTime+i*.18);o.stop(ctx.currentTime+i*.18+.32)});setTimeout(()=>ctx.close(),1000)}catch{}};
 useEffect(()=>{if(!running)return;timerDeadline.current=Date.now()+seconds*1000;const id=window.setInterval(()=>{const left=Math.max(0,Math.ceil(((timerDeadline.current||Date.now())-Date.now())/1000));setSeconds(left);if(left===0){clearInterval(id);timerDeadline.current=null;ding();setRunning(false);if(mode==="study"){const startedAt=activeSessionStartedAt.current??(Date.now()-1500*1000);const entry:PomodoroHistoryEntry={id:uid(),startedAt,durationSeconds:1500,subject:pomodoroSubject.trim()};setPomodoroHistory(items=>[entry,...items].slice(0,100));appendLearningEvent("pomodoro_completed",{subject:entry.subject,durationMinutes:Math.round(entry.durationSeconds/60),startedAt:new Date(entry.startedAt).toISOString()},{id:entry.id,entityId:entry.id,occurredAt:new Date(entry.startedAt+entry.durationSeconds*1000).toISOString()});activeSessionStartedAt.current=null;const completedCount=focusSessionsSinceLongBreak+1;if(completedCount>=4){setFocusSessionsSinceLongBreak(0);setRound(4);setMode("longBreak");setSeconds(900);onToast("Hoàn thành 4 phiên tập trung! Đã đến giờ nghỉ dài 15 phút.")}else{setFocusSessionsSinceLongBreak(completedCount);setRound(completedCount+1);setMode("shortBreak");setSeconds(300);onToast("Hoàn thành 25 phút tập trung! Bắt đầu giờ nghỉ 5 phút nhé.")}}else{const wasLongBreak=mode==="longBreak";setMode("study");setSeconds(1500);if(wasLongBreak){setRound(1);onToast("Đã hết giờ nghỉ dài. Bắt đầu chu kỳ tập trung mới nhé!")}else{onToast("Đã hết giờ nghỉ. Sẵn sàng cho phiên tập trung tiếp theo!")}}}},250);return()=>clearInterval(id)},[running,mode]);
 const completed=data.tasks.filter(t=>t.done).length;
 const todayKey=today||new Date().toLocaleDateString("sv-SE");
 const completedFocusToday=pomodoroHistory.filter(item=>new Date(item.startedAt).toLocaleDateString("sv-SE")===todayKey);
 const focusMinutesToday=Math.round(completedFocusToday.reduce((sum,item)=>sum+item.durationSeconds,0)/60);
 const focusTimeLabel=focusMinutesToday>=60?Math.floor(focusMinutesToday/60)+" giờ "+(focusMinutesToday%60?focusMinutesToday%60+" phút":""):focusMinutesToday+" phút";
 if(tab==="archive")return <LearningArchive/>;
  if(!ready)return <div className="grid min-h-[50vh] place-items-center text-sm text-slate-500">Đang tải dữ liệu học tập an toàn…</div>;
 if(!canPersist)return <div role="alert" className="mx-auto mt-10 max-w-xl rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center text-sm leading-6 text-amber-900">ISHTAR đang tạm dừng chỉnh sửa vì chưa thể xác nhận dữ liệu cloud mới nhất. Hãy tải lại trang để lấy bản mới nhất trước khi tiếp tục.</div>;
  if(tab==="overview")return <div className="ishtar-dashboard">
 <div className="ishtar-dashboard__greeting"><h1>Chào mừng trở lại, {name||"bạn"}!</h1><p>Học tập là hành trình, và bạn đang đi đúng hướng.</p></div>
 <div className="ishtar-dashboard__stats">
  <section className="ishtar-stat"><div className="ishtar-stat__icon"><CheckCircle2 size={22}/></div><div className="ishtar-stat__copy"><span>Nhiệm vụ</span><strong>{data.tasks.length?completed+"/"+data.tasks.length:"—"}</strong><small>{data.tasks.length?"đã hoàn thành":"chưa có nhiệm vụ"}</small></div><span className="ishtar-stat__star">✦</span></section>
  <section className="ishtar-stat"><div className="ishtar-stat__icon"><CalendarDays size={22}/></div><div className="ishtar-stat__copy"><span>Thời khóa biểu</span><strong>{data.sessions.length||"—"}</strong><small>{data.sessions.length?"buổi học đã lên lịch":"chưa xếp buổi học"}</small></div><span className="ishtar-stat__star">✦</span></section>
  <section className="ishtar-stat"><div className="ishtar-stat__icon"><BookOpen size={22}/></div><div className="ishtar-stat__copy"><span>Kho từ vựng</span><strong>{data.words.length||"—"}</strong><small>{data.words.length?"từ do bạn tự thêm":"chưa có từ vựng"}</small></div><span className="ishtar-stat__star">✦</span></section>
  <section className="ishtar-stat"><div className="ishtar-stat__icon"><Clock3 size={22}/></div><div className="ishtar-stat__copy"><span>Tập trung hôm nay</span><strong>{!ready||!focusMinutesToday?"—":focusTimeLabel}</strong><small>{!ready?"đang tải lịch sử":focusMinutesToday?completedFocusToday.length+" phiên hoàn thành":"chưa có phiên hoàn thành"}</small></div><span className="ishtar-stat__star">✦</span></section>
 </div>
 <div className="ishtar-dashboard__content"><ImportantEventsCalendar goals={data.goals} events={data.events} tasks={data.tasks} onEventsChange={(events)=>setData(d=>({...d,events}))} onNavigate={onNavigate}/></div>
 <section className="ishtar-quick"><div className="ishtar-quick__heading"><h2><Flame size={21}/>Bắt đầu nhanh</h2><span>Giữ nhịp học tập mỗi ngày</span></div><div className="ishtar-quick__actions">
 <button onClick={()=>onNavigate("tasks")}><Plus size={17}/>Thêm bài tập</button><button onClick={()=>onNavigate("schedule")}><CalendarDays size={17}/>Xếp lịch học</button><button onClick={()=>onNavigate("pomodoro")}><Play size={17}/>Bắt đầu Pomodoro</button><button onClick={()=>onNavigate("grades")}><Target size={17}/>Xem điểm</button>
 </div></section>
 </div>;
 if(tab==="tasks"){
 const totalTasks=data.tasks.length,completedTasks=data.tasks.filter(t=>t.done).length,progress=totalTasks?Math.round(completedTasks/totalTasks*100):0;
 const todayKey=today||new Date().toLocaleDateString("en-CA"),hoursLeft=(t:Task)=>t.due?new Date(t.due+"T23:59:59").getTime()-Date.now():Infinity,isOverdue=(t:Task)=>!t.done&&Boolean(t.due)&&hoursLeft(t)<0,isUrgent=(t:Task)=>!t.done&&Boolean(t.due)&&hoursLeft(t)<=48*60*60*1000;
 const filteredTasks=data.tasks.filter(t=>taskFilter==="all"?true:taskFilter==="done"?t.done:taskFilter==="overdue"?isOverdue(t):!t.done);
 const filters=[{id:"all" as const,label:"Tất cả"},{id:"pending" as const,label:"Chưa xong"},{id:"done" as const,label:"Đã xong"},{id:"overdue" as const,label:"Quá hạn"}];
 return <><Heading title="Bài tập & Deadline" desc="Lên kế hoạch, theo dõi hạn nộp và hoàn thành từng nhiệm vụ."/>
 <Card className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-4"><div><h2 className="text-lg font-bold text-slate-800">Tiến độ hoàn thành</h2><p className="mt-1 text-sm font-medium text-slate-500">Tiến độ: {progress}% ({completedTasks}/{totalTasks})</p></div><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 p-3 text-emerald-500"><CheckCircle2 size={25}/></span></div><div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Tiến độ hoàn thành bài tập" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{width:progress+"%"}}/></div></Card>
 <Card className="mt-5 rounded-2xl border border-slate-100 bg-white shadow-sm"><form id="task-form" onSubmit={addTask} className="grid items-end gap-3 md:grid-cols-3">
 <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Tên bài tập<input className={input+" border border-slate-200 bg-white"} placeholder="Ví dụ: Hoàn thành bài tập Toán" value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} required/></label>
 <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Môn học<input className={input+" border border-slate-200 bg-white"} placeholder="Ví dụ: Toán, Tiếng Anh..." value={taskSubject} onChange={e=>setTaskSubject(e.target.value)}/></label>
 <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Hạn nộp (không bắt buộc)<input className={input+" border border-slate-200 bg-white"} type="date" value={taskDue} onChange={e=>setTaskDue(e.target.value)}/></label>
 <div className="md:col-span-3 flex flex-wrap gap-2"><button type="submit" className="rounded-xl bg-blue-600 px-5 py-2.5 font-medium text-white transition-colors hover:bg-blue-700">{taskEditId?"Lưu thay đổi":"+ Thêm bài tập"}</button>{taskEditId&&<button type="button" onClick={()=>{setTaskTitle("");setTaskSubject("");setTaskDue("");setTaskEditId("");}} className="rounded-xl border border-slate-200 px-5 py-2.5 font-medium text-slate-600 hover:bg-slate-50">Hủy chỉnh sửa</button>}</div></form>
 <div className="mt-6 flex flex-wrap gap-2" aria-label="Lọc bài tập">{filters.map(filter=><button key={filter.id} type="button" aria-pressed={taskFilter===filter.id} onClick={()=>setTaskFilter(filter.id)} className={"rounded-full px-4 py-1.5 text-sm font-medium transition-all duration-200 "+(taskFilter===filter.id?"bg-blue-600 text-white":"border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")}>{filter.label}</button>)}</div>
 <div className="mt-5 space-y-2">{filteredTasks.length?filteredTasks.map(t=><div key={t.id} className={"flex items-center gap-3 rounded-2xl border p-4 transition-all duration-200 "+(t.done?"border-emerald-100 bg-emerald-50/40":isUrgent(t)?"border-red-200 bg-red-50/60 shadow-sm shadow-red-100":"border-emerald-100 bg-emerald-50/40 hover:border-emerald-200")}><button type="button" aria-label={t.done?"Đánh dấu chưa hoàn thành":"Đánh dấu hoàn thành"} onClick={()=>{if(!t.done)appendLearningEvent("task_completed",{title:t.title,subject:t.subject,due:t.due},{id:`task-completed-${t.id}-${Date.now()}`,entityId:t.id});setData(d=>({...d,tasks:d.tasks.map(x=>x.id===t.id?{...x,done:!x.done}:x)}))}}>{t.done?<CheckCircle2 className="text-emerald-500"/>:<Circle className="text-slate-300 transition-colors hover:text-blue-500"/>}</button><div className="min-w-0 flex-1"><p className={t.done?"font-medium text-slate-400 line-through":"font-semibold text-slate-800"}>{t.title}</p><p className="mt-1 text-xs text-slate-500">{t.subject} · {t.due?"Hạn nộp: "+new Date(t.due+"T12:00:00").toLocaleDateString("vi-VN"):"Chưa đặt hạn cuối"}</p></div>{t.due&&!t.done&&<span className={"shrink-0 rounded-full px-3 py-1 text-xs font-semibold "+(isUrgent(t)?"bg-red-100 text-red-700":"bg-emerald-100 text-emerald-700")}>{isOverdue(t)?"Quá hạn":isUrgent(t)?"Sắp đến hạn":"Còn thời gian"}</span>}{t.done&&<span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">Đã xong</span>}<button type="button" aria-label={"Sửa "+t.title} onClick={()=>{setTaskTitle(t.title);setTaskSubject(t.subject==="Khác"?"":t.subject);setTaskDue(t.due);setTaskEditId(t.id);document.getElementById("task-form")?.scrollIntoView({behavior:"smooth",block:"center"});}} className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"><Edit3 size={17}/></button><button type="button" aria-label={"Xóa "+t.title} onClick={()=>setData(d=>({...d,tasks:d.tasks.filter(x=>x.id!==t.id)}))} className="rounded-lg p-2 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-500"><Trash2 size={17}/></button></div>):<div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-10 text-center"><span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-300"><FolderOpen size={25}/></span><p className="text-sm text-slate-500">{totalTasks===0?"Chưa có bài tập nào. Hãy thêm một việc cần làm!":"Không có bài tập phù hợp với bộ lọc này."}</p></div>}</div></Card></>;
}
 if(tab==="schedule")return <><Heading title="Thời khóa biểu" desc="Lịch tuần theo trục 24 giờ. Các buổi học không được phép chồng lấn."/><Card><form onSubmit={e=>{e.preventDefault();const startMin=Number(session.start.slice(0,2))*60+Number(session.start.slice(3,5)),endMin=Number(session.end.slice(0,2))*60+Number(session.end.slice(3,5));if(!session.subject.trim()||endMin<=startMin){onToast("Giờ kết thúc phải sau giờ bắt đầu.");return}const conflict=data.sessions.some(s=>s.day===session.day&&s.id!==editSession&&startMin<Number(s.end.slice(0,2))*60+Number(s.end.slice(3,5))&&endMin>Number(s.start.slice(0,2))*60+Number(s.start.slice(3,5)));if(conflict){onToast("Khung giờ bị trùng với một buổi học khác trong ngày. Hãy chọn giờ khác.");return}setData(d=>({...d,sessions:[...d.sessions.filter(s=>s.id!==editSession),{...session,id:editSession||uid()}].sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start))}));setSession({id:"",subject:"",day:1,start:"08:00",end:"09:00"});setEditSession("")}} className="grid gap-2 md:grid-cols-5"><input className={input} placeholder="Tên môn học" value={session.subject} onChange={e=>setSession({...session,subject:e.target.value})} required/><select className={input} value={session.day} onChange={e=>setSession({...session,day:Number(e.target.value)})}>{days.map((d,i)=><option key={i} value={i+1}>{d}</option>)}</select><input className={input} type="time" value={session.start} onChange={e=>setSession({...session,start:e.target.value})}/><input className={input} type="time" value={session.end} onChange={e=>setSession({...session,end:e.target.value})}/><button className="rounded-2xl bg-sky-500 px-3 py-3 text-sm font-semibold text-white">{editSession?"Lưu chỉnh sửa":"Thêm môn học"}</button></form><div className="mt-5 overflow-x-auto"><div className="min-w-[900px]"><div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-slate-200">{days.map(d=><div key={d} className="p-2 text-center text-xs font-bold">{d}</div>)}</div><div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]"><div className="relative h-[1440px]">{Array.from({length:24},(_,h)=><div key={h} className="absolute right-2 -translate-y-2 text-[10px] text-slate-400" style={{top:h*60}}>{String(h).padStart(2,"0")}:00</div>)}</div>{days.map((day,i)=><div key={day} className="relative h-[1440px] border-l border-slate-100 bg-slate-50/40">{Array.from({length:24},(_,h)=><div key={h} className="absolute w-full border-t border-slate-200/80" style={{top:h*60}}/>)}{data.sessions.filter(s=>s.day===i+1).map(s=>{const top=Number(s.start.slice(0,2))*60+Number(s.start.slice(3,5)),bottom=Number(s.end.slice(0,2))*60+Number(s.end.slice(3,5));return <div key={s.id} className="absolute z-10 w-[94%] overflow-hidden rounded-lg border border-blue-200 bg-blue-100 p-1.5 text-xs text-blue-900" style={{top:top,height:Math.max(20,bottom-top),left:"3%"}}><b>{s.subject}</b><p>{s.start}–{s.end}</p><div className="mt-1 flex gap-2"><button type="button" onClick={()=>{setSession(s);setEditSession(s.id)}}>Sửa</button><button type="button" onClick={()=>setData(d=>({...d,sessions:d.sessions.filter(x=>x.id!==s.id)}))}>Xóa</button></div></div>})}</div>)}</div></div></div></Card></>; if(tab==="grades")return <><Heading title="Điểm số & GPA" desc="Quản lý điểm theo môn học và tự động tính trung bình có trọng số."/><Card><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Bảng điểm của bạn</h3><div className="flex rounded-xl bg-blue-50 p-1"><button type="button" onClick={()=>setGradeMode("ten")} className={"rounded-lg px-3 py-2 text-sm "+(gradeMode==="ten"?"bg-blue-500 text-white":"text-blue-700")}>Thang 10</button><button type="button" onClick={()=>setGradeMode("four")} className={"rounded-lg px-3 py-2 text-sm "+(gradeMode==="four"?"bg-blue-500 text-white":"text-blue-700")}>GPA 4.0</button></div></div><form onSubmit={e=>{e.preventDefault();const score=Number(gradeDraft.score),weight=Number(gradeDraft.weight);if(!gradeDraft.subject.trim()||!Number.isFinite(score)||score<0||score>10||!Number.isFinite(weight)||weight<=0)return;const gradeId=uid();setData(d=>({...d,grades:[...d.grades,{id:gradeId,subject:gradeDraft.subject.trim(),score,weight}]}));appendLearningEvent("grade_recorded",{subject:gradeDraft.subject.trim(),score,weight},{entityId:gradeId});setGradeDraft({subject:"",weight:"1",score:""})}} className="grid gap-2 md:grid-cols-[1.5fr_1fr_1fr_auto]"><input className={input} placeholder="Tên môn học" value={gradeDraft.subject} onChange={e=>setGradeDraft(v=>({...v,subject:e.target.value}))} required/><input className={input} type="number" min="0.1" step="0.1" placeholder="Tín chỉ / hệ số" value={gradeDraft.weight} onChange={e=>setGradeDraft(v=>({...v,weight:e.target.value}))} required/><input className={input} type="number" min="0" max="10" step="0.1" placeholder="Điểm (0–10)" value={gradeDraft.score} onChange={e=>setGradeDraft(v=>({...v,score:e.target.value}))} required/><button className="rounded-2xl bg-sky-500 px-5 py-3 text-sm font-semibold text-white">Thêm điểm</button></form><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-blue-50 text-blue-800"><tr><th className="rounded-l-xl p-3">Môn học</th><th className="p-3">Hệ số</th><th className="p-3">Điểm /10</th><th className="p-3">Hiển thị</th><th className="rounded-r-xl p-3">Thao tác</th></tr></thead><tbody>{data.grades.map(g=><tr key={g.id} className="border-b border-blue-50"><td className="p-3 font-semibold">{g.subject}</td><td className="p-3">{g.weight}</td><td className="p-3">{g.score.toFixed(1)}</td><td className="p-3">{gradeMode==="ten"?g.score.toFixed(2):(g.score*0.4).toFixed(2)}</td><td className="p-3"><button type="button" onClick={()=>setData(d=>({...d,grades:d.grades.filter(x=>x.id!==g.id)}))} className="text-rose-500">Xóa</button></td></tr>)}</tbody></table>{!data.grades.length&&<Empty>Chưa có điểm số. Hãy thêm môn học đầu tiên.</Empty>}</div>{(()=>{const totalWeight=data.grades.reduce((s,g)=>s+g.weight,0);const average=totalWeight?data.grades.reduce((s,g)=>s+g.score*g.weight,0)/totalWeight:null;return <div className="mt-5 rounded-2xl bg-blue-50 p-5"><p className="text-sm font-semibold text-blue-700">Điểm trung bình có trọng số</p><p className="mt-1 text-3xl font-extrabold text-blue-900">{average===null?"—":gradeMode==="ten"?average.toFixed(2)+"/10":(average*0.4).toFixed(2)+"/4.0"}</p><p className="mt-2 text-xs text-blue-600">GPA 4.0 đang dùng quy đổi tuyến tính tham khảo: điểm thang 10 × 4 / 10; không thay thế quy định của từng trường.</p></div>})()}</Card></>;
 if(tab==="pomodoro"){
  const todayKey=new Date().toLocaleDateString("sv-SE");
  const todayHistory=pomodoroHistory.filter(item=>new Date(item.startedAt).toLocaleDateString("sv-SE")===todayKey);
  const todayMinutes=Math.round(todayHistory.reduce((sum,item)=>sum+item.durationSeconds,0)/60);
  const modeLabel=mode==="study"?"Tập trung":mode==="shortBreak"?"Nghỉ ngắn":"Nghỉ dài";
  const selectPomodoroMode=(next:"study"|"shortBreak"|"longBreak")=>{
   if(running)return;
   setMode(next);
   setSeconds(next==="study"?1500:next==="shortBreak"?300:900);
   activeSessionStartedAt.current=null;
  };
  const addPomodoroSubject=(e:React.FormEvent)=>{
   e.preventDefault();
   const subject=pomodoroSubjectDraft.trim();
   if(!subject)return;
   const existing=data.subjects.find(item=>item.toLocaleLowerCase()===subject.toLocaleLowerCase());
   if(existing){setPomodoroSubject(existing);setPomodoroSubjectDraft("");onToast("Môn học này đã có trong danh sách.");return;}
   setData(d=>({...d,subjects:[...d.subjects,subject]}));
   setPomodoroSubject(subject);
   setPomodoroSubjectDraft("");
   onToast("Đã thêm môn học và chọn cho phiên Pomodoro.");
  };
  return <div className="ishtar-pomodoro-page">
   <Heading title="Pomodoro" desc="Tập trung theo từng phiên, nghỉ ngắn sau mỗi phiên và nghỉ dài sau 4 phiên hoàn thành."/>
   <div className="ishtar-pomodoro-layout">
    <Card className="ishtar-pomodoro-focus">
     <div className="ishtar-pomodoro-mode" role="group" aria-label="Chế độ Pomodoro">
      <button type="button" disabled={running} aria-pressed={mode==="study"} onClick={()=>selectPomodoroMode("study")}>Tập trung</button>
      <button type="button" disabled={running} aria-pressed={mode==="shortBreak"} onClick={()=>selectPomodoroMode("shortBreak")}>Nghỉ ngắn</button>
      <button type="button" disabled={running} aria-pressed={mode==="longBreak"} onClick={()=>selectPomodoroMode("longBreak")}>Nghỉ dài</button>
     </div>
     <div className="ishtar-pomodoro-subject">
      <label htmlFor="pomodoro-subject">Môn học <span>(không bắt buộc)</span></label>
      <div className="ishtar-pomodoro-subject__select">
       <select id="pomodoro-subject" value={pomodoroSubject} onChange={e=>setPomodoroSubject(e.target.value)} disabled={running}>
        <option value="">Không gắn môn học</option>
        {data.subjects.map(subject=><option key={subject} value={subject}>{subject}</option>)}
       </select>
      </div>
      <form className="ishtar-pomodoro-add-subject" onSubmit={addPomodoroSubject}>
       <label htmlFor="pomodoro-new-subject">+ Thêm môn học mới</label>
       <div className="ishtar-pomodoro-add-subject__row">
        <input id="pomodoro-new-subject" aria-label="Tên môn học mới" value={pomodoroSubjectDraft} onChange={e=>setPomodoroSubjectDraft(e.target.value)} placeholder="Ví dụ: IELTS, SAT, Toán..." maxLength={40} disabled={running}/>
        <button type="submit" disabled={running||!pomodoroSubjectDraft.trim()}>+ Thêm môn</button>
       </div>
      </form>
     </div>
     <div className="ishtar-pomodoro-clock" aria-live="off">
      <div>
       <span>{modeLabel}</span>
       <strong>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</strong>
       <small>Phiên {round}/4</small>
      </div>
     </div>
     <div className="ishtar-pomodoro-controls">
      <button type="button" onClick={()=>{if(!running&&mode==="study"&&activeSessionStartedAt.current===null)activeSessionStartedAt.current=Date.now();setRunning(v=>!v)}} className="ishtar-pomodoro-start">{running?<Pause size={18}/>:<Play size={18}/>} {running?"Tạm dừng":"Bắt đầu"}</button>
      <button type="button" onClick={()=>{setRunning(false);timerDeadline.current=null;activeSessionStartedAt.current=null;setMode("study");setSeconds(1500);setRound(focusSessionsSinceLongBreak+1)}} className="ishtar-pomodoro-reset"><RotateCcw size={17}/> Đặt lại</button>
     </div>
     <p className="ishtar-pomodoro-note">Phiên tập trung chỉ được ghi vào lịch sử khi hoàn thành đủ 25 phút. Bạn có thể tạm dừng và tiếp tục bất cứ lúc nào.</p>
    </Card>
    <div className="ishtar-pomodoro-stats">
     <div className="ishtar-pomodoro-stat-grid">
      <Card className="ishtar-pomodoro-stat"><span>Thời gian tập trung hôm nay</span><strong>{todayMinutes}<small>phút</small></strong></Card>
      <Card className="ishtar-pomodoro-stat"><span>Phiên hoàn thành hôm nay</span><strong>{todayHistory.length}<small>phiên</small></strong></Card>
      <Card className="ishtar-pomodoro-stat"><span>Tiến độ chu kỳ hiện tại</span><strong>{focusSessionsSinceLongBreak}<small>/ 4 phiên</small></strong></Card>
     </div>
     <Card className="ishtar-pomodoro-history">
      <div className="ishtar-pomodoro-history__heading">
       <div><h2>Lịch sử phiên học</h2><p>Lưu tối đa 100 phiên gần nhất trên trình duyệt này.</p></div>
       <span>{pomodoroHistory.length} phiên</span>
      </div>
      <div className="ishtar-pomodoro-history__list">
       {pomodoroHistory.length?pomodoroHistory.slice(0,12).map(item=><div key={item.id} className="ishtar-pomodoro-history__item">
        <div><b>{item.subject||"Không gắn môn học"}</b><small>{new Date(item.startedAt).toLocaleString("vi-VN",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})}</small></div>
        <strong>{Math.round(item.durationSeconds/60)} phút</strong>
       </div>):<Empty>Chưa có phiên học hoàn thành. Phiên đầu tiên sẽ xuất hiện ở đây.</Empty>}
      </div>
     </Card>
    </div>
   </div>
  </div>;
 }
 if(tab==="resources")return <><Heading title="Tài liệu" desc="Lưu đường dẫn học tập, đánh dấu sao và ưu tiên tài liệu quan trọng."/><Card><form onSubmit={e=>{e.preventDefault();const url=resource.url.trim();try{const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw new Error()}catch{onToast("Vui lòng nhập URL hợp lệ bắt đầu bằng http:// hoặc https://");return}if(!resource.title.trim())return;if(editingResource){setData(d=>({...d,resources:d.resources.map(r=>r.id===editingResource?{...r,title:resource.title.trim(),url}:r)}));setEditingResource("")}else setData(d=>({...d,resources:[...d.resources,{...resource,id:uid(),title:resource.title.trim(),url,isStarred:false}]}));setResource({id:"",title:"",url:""})}} className="grid gap-2 md:grid-cols-[1fr_1.5fr_auto]"><input className={input} placeholder="Tên tài liệu" value={resource.title} onChange={e=>setResource({...resource,title:e.target.value})} required/><input className={input} type="url" placeholder="https://..." value={resource.url} onChange={e=>setResource({...resource,url:e.target.value})} required/><button className="rounded-2xl bg-sky-500 px-5 py-3 text-sm font-semibold text-white">{editingResource?"Lưu chỉnh sửa":"Thêm tài liệu"}</button></form><div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.resources.length?[...data.resources].sort((a,b)=>Number(Boolean(b.isStarred))-Number(Boolean(a.isStarred))).map(r=><div key={r.id} className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4"><div className="flex items-start justify-between"><BookOpen className="mb-3 text-sky-500"/><button type="button" aria-label={r.isStarred?"Bỏ yêu thích":"Đánh dấu yêu thích"} onClick={()=>setData(d=>({...d,resources:d.resources.map(x=>x.id===r.id?{...x,isStarred:!x.isStarred}:x)}))}><Star size={19} className={r.isStarred?"fill-amber-400 text-amber-500":"text-slate-300"}/></button></div><b>{r.title}</b><p className="mt-2 break-all text-xs text-stone-400">{r.url}</p><div className="mt-4 flex flex-wrap items-center gap-3"><a href={r.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-sky-600">Mở <ExternalLink size={13}/></a><button type="button" onClick={()=>{setResource({id:r.id,title:r.title,url:r.url});setEditingResource(r.id)}} className="text-xs text-blue-600">Sửa</button><button type="button" onClick={()=>setData(d=>({...d,resources:d.resources.filter(x=>x.id!==r.id)}))} className="text-xs text-rose-400">Xóa</button></div></div>):<div className="sm:col-span-2 lg:col-span-3"><Empty>Chưa có tài liệu. Hãy thêm tài liệu đầu tiên.</Empty></div>}</div></Card></>;
 if(tab==="language")return <><Heading title="Mục tiêu ngôn ngữ" desc="Theo dõi nhiều chứng chỉ và ghi lại điểm thi thử theo đúng thang điểm của từng kỳ thi."/><Card><form onSubmit={e=>{e.preventDefault();const exam=goal.exam,target=goal.target,scale=examScales[exam];const validTarget=exam==="JLPT"?["N1","N2","N3","N4","N5"].includes(target):isValidExamScore(exam,Number(target));if(!validTarget){onToast(exam==="JLPT"?"Hãy chọn cấp độ JLPT từ N1 đến N5.":"Điểm mục tiêu không đúng thang điểm hoặc bước điểm của kỳ thi.");return}const g:Goal={id:uid(),exam,target,examDate:goal.examDate,createdAt:new Date().toISOString().slice(0,10),scoreMin:scale.min,scoreMax:scale.max,scores:[]};setData(d=>({...d,goals:[...d.goals,g]}));setGoal({exam:"IELTS",target:"7.0",examDate:"",score:""})}} className="grid gap-2 md:grid-cols-4"><select className={input} value={goal.exam} onChange={e=>{const next=e.target.value;setGoal({...goal,exam:next,target:examScales[next].defaultTarget})}}><option>IELTS</option><option>SAT</option><option>JLPT</option><option>TOEIC</option></select>{goal.exam==="JLPT"?<select className={input} aria-label="Cấp độ JLPT mục tiêu" value={goal.target} onChange={e=>setGoal({...goal,target:e.target.value})}><option value="N1">N1</option><option value="N2">N2</option><option value="N3">N3</option><option value="N4">N4</option><option value="N5">N5</option></select>:<input className={input} type="number" min={examScales[goal.exam].min} max={examScales[goal.exam].max} step={examScales[goal.exam].step} placeholder={examScales[goal.exam].placeholder} value={goal.target} onChange={e=>setGoal({...goal,target:e.target.value})} required/>}<input className={input} type="date" value={goal.examDate} onChange={e=>setGoal({...goal,examDate:e.target.value})} required/><button className="rounded-2xl bg-sky-500 px-4 py-3 text-sm font-semibold text-white">Thêm mục tiêu</button></form><p className="mt-2 text-xs text-stone-400">IELTS: band 0–9, bước 0.5 · SAT: 400–1600, bước 10 · JLPT: chọn cấp độ N1–N5, điểm tổng 0–180 · TOEIC Listening & Reading: 10–990, bước 5.</p><div className="mt-6 space-y-5">{data.goals.length?data.goals.map(g=><GoalPanel key={g.id} goal={g} score={scoreEntry[g.id]||""} setScore={v=>setScoreEntry(s=>({...s,[g.id]:v}))} addScore={v=>{const n=Number(v);if(!v||!isValidExamScore(g.exam,n)){onToast("Điểm thi thử không hợp lệ. Hãy kiểm tra thang điểm và bước điểm của kỳ thi.");return}const scoreId=uid();setData(d=>({...d,goals:d.goals.map(x=>x.id===g.id?{...x,scores:[...x.scores,{id:scoreId,date:new Date().toISOString().slice(0,10),score:n}]}:x)}));appendLearningEvent("goal_score_recorded",{exam:g.exam,score:n},{entityId:scoreId});setScoreEntry(s=>({...s,[g.id]:""}))}} remove={()=>setData(d=>({...d,goals:d.goals.filter(x=>x.id!==g.id)}))}/>):<Empty>Chưa có mục tiêu nào. Hãy thêm chứng chỉ đầu tiên.</Empty>}</div></Card></>;
 if(tab==="playlist")return null;
 if(tab==="settings")return <><Heading title="Cài đặt" desc="Quản lý giao diện và thông tin tài khoản của bạn."/><div className="space-y-4">
 <Card className="border border-blue-100/70 shadow-[0_8px_30px_rgba(30,64,175,0.04)]"><div className="mb-5 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600"><Sun size={23}/></span><div><h3 className="text-lg font-bold text-slate-800">Chế độ hiển thị</h3><p className="text-sm text-slate-500">Chọn chế độ giao diện phù hợp với bạn</p></div></div><div className="grid gap-4 md:grid-cols-2">
 <button type="button" onClick={()=>setTheme("blue")} className={"flex min-h-[96px] items-center gap-4 rounded-2xl border p-4 text-left transition "+(theme==="blue"?"border-blue-400 bg-blue-50/50 ring-1 ring-blue-200":"border-slate-200 hover:border-blue-200")}><span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-blue-50 text-blue-600"><Sun size={27}/></span><span className="min-w-0 flex-1"><b className="text-slate-800">Sáng</b><span className="mt-0.5 block text-sm text-slate-500">Bright Mode</span><span className="mt-2 block text-xs text-slate-500">Giao diện sáng, tươi sáng, dễ nhìn</span></span></button>
 <button type="button" onClick={()=>setTheme("dark")} className={"flex min-h-[108px] items-start gap-4 rounded-2xl border p-4 text-left transition "+(theme==="dark"?"border-blue-400 bg-blue-50/50 ring-1 ring-blue-200":"border-slate-200 hover:border-blue-200") }><span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700"><Moon size={27}/></span><span className="min-w-0 flex-1"><b className="text-slate-800">Tối</b><span className="mt-0.5 block text-sm text-slate-500">Giao diện tối</span><span className="mt-2 block text-xs text-slate-500">Giảm độ sáng khi học vào buổi tối</span></span></button>
 </div></Card>
 <Card className="border border-blue-100/70 shadow-[0_8px_30px_rgba(30,64,175,0.04)]"><div className="flex items-center gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-50 text-violet-600"><BookOpen size={23}/></span><div className="min-w-0 flex-1"><h3 className="text-lg font-bold text-slate-800">Trợ lý ảo</h3><p className="text-sm text-slate-500">Bật để hiển thị trợ lý học tập nổi ở góc màn hình; tắt để ẩn trợ lý.</p></div><button type="button" role="switch" aria-checked={assistantEnabled} aria-label="Bật hoặc tắt trợ lý ảo" onClick={()=>onAssistantChange(!assistantEnabled)} className={"relative ml-2 inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 "+(assistantEnabled?"border-amber-700 bg-amber-500":"border-slate-400 bg-slate-300")}><span className={"absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-md transition-transform "+(assistantEnabled?"translate-x-5":"translate-x-0")}/></button></div><p className={"mt-3 text-xs font-medium "+(assistantEnabled?"text-emerald-600":"text-slate-400")}>{assistantEnabled?"Trợ lý ảo đang bật":"Trợ lý ảo đang tắt"}</p></Card>
 <Card className="border border-blue-100/70 shadow-[0_8px_30px_rgba(30,64,175,0.04)]"><div className="mb-5 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600"><ImageIcon size={23}/></span><div><h3 className="text-lg font-bold text-slate-800">Hình nền tùy chỉnh</h3><p className="text-sm text-slate-500">Tùy chọn hình nền cho không gian học tập</p></div></div><div className="rounded-2xl border border-slate-200 p-4"><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><div className="h-28 w-full overflow-hidden rounded-xl bg-gradient-to-br from-sky-100 via-blue-50 to-indigo-100 sm:w-56">{wallpaper?<img src={wallpaper} alt="Ảnh nền ứng dụng" className="h-full w-full object-cover" style={{objectPosition:`center ${wallpaperOffsetY}%`}}/>:<div className="grid h-full place-items-center text-blue-400"><ImageIcon size={32}/><span className="mt-1 text-xs">Chưa chọn ảnh nền</span></div>}</div><div className="min-w-0 flex-1"><b className="text-sm text-slate-800">{wallpaper?"Ảnh nền tùy chỉnh":"Hình nền mặc định"}</b><p className="mt-1 text-xs leading-5 text-slate-500">Tải ảnh JPG, PNG hoặc WebP. Ảnh nền hiển thị rõ phía sau không gian học tập. Bạn có thể đặt lại mặc định bất cứ lúc nào.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>wallpaperInputRef.current?.click()} className="rounded-xl bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600"><Camera size={15} className="mr-2 inline"/>{wallpaper?"Thay ảnh nền":"Chọn ảnh từ thiết bị"}</button><input ref={wallpaperInputRef} type="file" accept="image/*" className="hidden" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")){onToast("Vui lòng chọn một tệp hình ảnh.");e.target.value="";return}if(file.size>20*1024*1024){onToast("Ảnh gốc tối đa 20 MB.");e.target.value="";return}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const max=1100,scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext("2d");if(!ctx){onToast("Trình duyệt không thể xử lý ảnh này.");return}ctx.drawImage(img,0,0,canvas.width,canvas.height);let quality=0.72;let output=canvas.toDataURL("image/jpeg",quality);while(output.length>650_000&&quality>0.24){quality-=0.08;output=canvas.toDataURL("image/jpeg",quality)}if(output.length>650_000){onToast("Ảnh vẫn còn quá nặng sau khi nén. Hãy chọn ảnh khác.");return}onWallpaperChange(output);onToast("Đã áp dụng ảnh làm hình nền ứng dụng.")};img.onerror=()=>onToast("Không đọc được ảnh. Hãy thử tệp ảnh khác.");img.src=String(reader.result||"")};reader.onerror=()=>onToast("Không thể đọc tệp ảnh.");reader.readAsDataURL(file);e.target.value=""}}/>{wallpaper&&<div className="mt-4 w-full max-w-xl"><div className="mb-2 flex items-center justify-between gap-3"><label htmlFor="wallpaper-offset-y" className="text-sm font-semibold text-slate-700">Căn chỉnh vị trí ảnh nền</label><span className="text-sm font-bold tabular-nums text-amber-600">{wallpaperOffsetY}%</span></div><input id="wallpaper-offset-y" type="range" min="0" max="100" step="1" value={wallpaperOffsetY} onChange={e=>onWallpaperOffsetYChange(Number(e.target.value))} className="w-full accent-amber-500"/><div className="flex justify-between text-xs text-slate-400"><span>Phía trên</span><span>Ở giữa</span><span>Phía dưới</span></div></div>}{wallpaper&&<button type="button" onClick={()=>{onWallpaperChange("");onToast("Đã khôi phục hình nền mặc định.")}} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Đặt lại mặc định</button>}</div></div></div></div></Card>
 <Card className="border border-blue-100/70 shadow-[0_8px_30px_rgba(30,64,175,0.04)]"><div className="mb-5 flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600"><UserRound size={23}/></span><div><h3 className="text-lg font-bold text-slate-800">Tài khoản</h3><p className="text-sm text-slate-500">Quản lý thông tin tài khoản của bạn</p></div></div><div className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-3 sm:flex-row sm:items-center"><img src={avatar||"/isthar-avatar.png"} alt="Ảnh đại diện" className="h-14 w-14 rounded-full object-cover"/><div className="min-w-0 flex-1"><b className="text-sm text-slate-800">{name||"Người dùng"}</b><p className="text-xs text-slate-500">Thông tin cá nhân</p></div><button type="button" onClick={()=>{setProfileName(name);setProfileAvatarFile(null);setProfileAvatarPreview(avatar);setProfileOpen(true)}} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Chỉnh sửa</button></div></Card>
 <DataBackup onToast={onToast}/>
 </div>{profileOpen&&<div className="fixed inset-0 z-[80] grid place-items-center bg-slate-900/40 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)setProfileOpen(false)}}><div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"><div className="mb-5 flex items-center justify-between"><h3 className="text-xl font-bold text-slate-800">Chỉnh sửa tài khoản</h3><button type="button" onClick={()=>setProfileOpen(false)} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"><X size={20}/></button></div><label className="mb-2 block text-sm font-semibold text-slate-700">Tên hiển thị</label><input className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-blue-400" value={profileName} onChange={e=>setProfileName(e.target.value)} maxLength={40}/><div className="mt-5 flex items-center gap-4"><img src={profileAvatarPreview||"/isthar-avatar.png"} alt="Ảnh đại diện xem trước" className="h-16 w-16 rounded-full object-cover"/><label className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Camera size={16} className="mr-2 inline"/>Chọn ảnh đại diện<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)){onToast("Chỉ hỗ trợ ảnh PNG, JPG hoặc WebP.");e.target.value="";return}if(file.size>500*1024){onToast("Ảnh đại diện tối đa 500 KB để đồng bộ an toàn.");e.target.value="";return}setProfileAvatarFile(file);const reader=new FileReader();reader.onload=()=>setProfileAvatarPreview(String(reader.result||""));reader.readAsDataURL(file);e.target.value=""}}/></label></div><div className="mt-7 flex justify-end gap-2"><button type="button" onClick={()=>{setProfileOpen(false);setProfileAvatarFile(null);setProfileAvatarPreview(avatar);setProfileName(name)}} className="rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-200">Hủy</button><button type="button" onClick={()=>{const v=profileName.trim();if(!v){onToast("Tên hiển thị không được để trống.");return}setData(d=>({...d,name:v,avatar:profileAvatarPreview||d.avatar}));onNameChange(v);if(profileAvatarFile)onAvatarChange(profileAvatarFile);setProfileOpen(false);setProfileAvatarFile(null);onToast("Đã lưu thay đổi tài khoản.")}} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-700">Lưu thay đổi</button></div></div></div>}</>;
 if(tab==="flashcards")return <VocabularyVault words={data.words} onWordsChange={words=>setData(d=>({...d,words}))} dailyWords={dailyWords} today={today} knownWords={knownWords} onKnownWordsChange={setKnownWords} sessionData={flashcardSessions[today]} onSessionChange={(date,value)=>setFlashcardSessions(current=>({...current,[date]:value}))} onToast={onToast}/>;
 return null;
}
function GoalPanel({goal,score,setScore,addScore,remove}:{goal:Goal;score:string;setScore:(v:string)=>void;addScore:(v:string)=>void;remove:()=>void}){
 const scale=examScales[goal.exam]||examScales.IELTS;
 const chart=goal.scores.map(s=>({date:s.date,score:s.score}));
 const chartMin=Math.min(scale.min,...chart.map(s=>s.score)),chartMax=Math.max(scale.max,...chart.map(s=>s.score));
 const scoreLabel=goal.exam==="IELTS"?"Band IELTS (0–9, bước 0.5)":goal.exam==="SAT"?"Điểm SAT (400–1600, bước 10)":goal.exam==="JLPT"?"Tổng điểm JLPT (0–180)":"Điểm TOEIC L&R (10–990, bước 5)";
 return <div className="rounded-3xl bg-stone-50 p-4 sm:p-5"><div className="flex items-center justify-between"><div><b>{goal.exam} · mục tiêu {goal.target}</b><p className="text-xs text-stone-400">Ngày thi: {goal.examDate}</p></div><button onClick={remove}><Trash2 size={17} className="text-stone-300"/></button></div><form onSubmit={e=>{e.preventDefault();addScore(score)}} className="mt-4 flex gap-2"><input className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2 text-sm outline-none ring-1 ring-stone-100" type="number" min={scale.min} max={scale.max} step={scale.step} placeholder={scoreLabel} value={score} onChange={e=>setScore(e.target.value)}/><button className="rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white">Thêm điểm</button></form><div className="mt-4 h-56 w-full">{chart.length?<ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" stroke="#eeeae4"/><XAxis dataKey="date" tick={{fontSize:11}}/><YAxis domain={[chartMin,chartMax]} ticks={scale.ticks} tick={{fontSize:11}}/><Tooltip/><Line type="monotone" dataKey="score" stroke="#38a3d1" strokeWidth={3} dot={{r:4}}/></LineChart></ResponsiveContainer>:<div className="grid h-full place-items-center text-sm text-stone-400">Thêm điểm thi thử để tạo biểu đồ tiến độ.</div>}</div></div>
}
