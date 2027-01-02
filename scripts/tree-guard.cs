using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Diagnostics;
using System.ComponentModel;
using System.Runtime.InteropServices;
class TreeGuard {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 struct SI { public int cb; public string reserved,desktop,title; public int x,y,xsize,ysize,xchars,ychars,fill,flags; public short show,cbReserved2; public IntPtr reserved2,input,output,error; }
 [StructLayout(LayoutKind.Sequential)] struct SIX { public SI si; public IntPtr list; }
 [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process,thread; public int pid,tid; }
 [StructLayout(LayoutKind.Sequential)] struct BasicLimit { public long perProcess,perJob; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
 [StructLayout(LayoutKind.Sequential)] struct Io { public ulong a,b,c,d,e,f; }
 [StructLayout(LayoutKind.Sequential)] struct ExtendedLimit { public BasicLimit basic; public Io io; public UIntPtr processMemory,jobMemory,peakProcess,peakJob; }
 [StructLayout(LayoutKind.Sequential)] struct Accounting { public long totalUser,totalKernel,periodUser,periodKernel; public uint faults,total,active,terminated; }
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr a,string name);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int cls,ref ExtendedLimit data,uint len);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int cls,out Accounting data,uint len,IntPtr returned);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr job,uint code);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetHandleInformation(IntPtr h,uint mask,uint flags);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,int flags,ref IntPtr size);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list,uint flags,IntPtr attr,IntPtr value,IntPtr size,IntPtr prev,IntPtr ret);
 [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string app,StringBuilder cmd,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref SIX si,out PI pi);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 static void Check(bool ok){if(!ok)throw new Win32Exception(Marshal.GetLastWin32Error());}
 static string Quote(string s){
  var b=new StringBuilder("\"");int slash=0;
  foreach(char c in s){if(c=='\\'){slash++;continue;}if(c=='"'){b.Append('\\',slash*2+1);b.Append(c);}else{b.Append('\\',slash);b.Append(c);}slash=0;}
  b.Append('\\',slash*2);b.Append('"');return b.ToString();
 }
 static uint Active(IntPtr job){Accounting a;Check(QueryInformationJobObject(job,1,out a,(uint)Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero));return a.active;}
 static int Run(FileStream file,string[] args,string jobId){
  IntPtr job=IntPtr.Zero,list=IntPtr.Zero,lockVal=IntPtr.Zero,jobVal=IntPtr.Zero,size=IntPtr.Zero;bool initialized=false;PI pi=new PI();
  var handle=file.SafeFileHandle.DangerousGetHandle();
  try{
   job=CreateJobObject(IntPtr.Zero,"Local\\PGFreeFirst-"+jobId);int createError=Marshal.GetLastWin32Error();Check(job!=IntPtr.Zero);if(createError==183)throw new Exception("job collision");
   var lim=new ExtendedLimit();lim.basic.flags=0x2000;Check(SetInformationJobObject(job,9,ref lim,(uint)Marshal.SizeOf(typeof(ExtendedLimit))));
   StartWitness(args[0],jobId);
   InitializeProcThreadAttributeList(IntPtr.Zero,2,0,ref size);Check(size!=IntPtr.Zero);
   list=Marshal.AllocHGlobal(size);lockVal=Marshal.AllocHGlobal(IntPtr.Size);jobVal=Marshal.AllocHGlobal(IntPtr.Size);
   Check(InitializeProcThreadAttributeList(list,2,0,ref size));initialized=true;
   Check(SetHandleInformation(handle,1,1));Marshal.WriteIntPtr(lockVal,handle);Marshal.WriteIntPtr(jobVal,job);
   Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x00020002),lockVal,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero));
   Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x0002000D),jobVal,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero));
   var sx=new SIX();sx.si.cb=Marshal.SizeOf(typeof(SIX));sx.list=list;
   var cmd=new StringBuilder();for(int i=1;i<args.Length;i++){if(i>1)cmd.Append(' ');cmd.Append(Quote(args[i]));}
   Check(CreateProcess(args[1],cmd,IntPtr.Zero,IntPtr.Zero,true,0x08080004,IntPtr.Zero,null,ref sx,out pi));
   Check(ResumeThread(pi.thread)!=0xffffffff);
   var clock=Stopwatch.StartNew();bool timedOut=false;
   while(Active(job)>0){
    if(clock.ElapsedMilliseconds>30000&&!timedOut){Check(TerminateJobObject(job,124));timedOut=true;}
    if(clock.ElapsedMilliseconds>35000)throw new Exception("tree termination unverified");
    Thread.Sleep(25);
   }
   uint code;Check(GetExitCodeProcess(pi.process,out code));return timedOut?124:(int)code;
  }finally{
   SetHandleInformation(handle,1,0);
   if(pi.thread!=IntPtr.Zero)CloseHandle(pi.thread);if(pi.process!=IntPtr.Zero)CloseHandle(pi.process);
   if(job!=IntPtr.Zero)CloseHandle(job);
   if(initialized)DeleteProcThreadAttributeList(list);
   if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list);if(lockVal!=IntPtr.Zero)Marshal.FreeHGlobal(lockVal);if(jobVal!=IntPtr.Zero)Marshal.FreeHGlobal(jobVal);
  }
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr OpenJobObject(uint access,bool inherit,string name);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool IsProcessInJob(IntPtr process,IntPtr job,out bool result);
 [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
 static int Verify(string marker){
  using(var f=new FileStream(marker,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
  using(var r=new StreamReader(f)){
   var text=r.ReadToEnd();
   var match=System.Text.RegularExpressions.Regex.Match(text,"^\\{\"guardPid\":[0-9]+,\"mode\":\"fail-closed-tree\",\"jobId\":\"([a-f0-9]{32})\"\\}$");
   if(!match.Success)return 125;
   var job=OpenJobObject(4,false,"Local\\PGFreeFirst-"+match.Groups[1].Value);
   if(job==IntPtr.Zero)return 125;
   try{bool member;Check(IsProcessInJob(GetCurrentProcess(),job,out member));return member?0:125;}
   finally{CloseHandle(job);}
  }
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetFileInformationByHandle(Microsoft.Win32.SafeHandles.SafeFileHandle file,int kind,ref int data,uint size);
 static FileStream OpenMarker(string path,bool create){
  var h=CreateFile(path,0xC0010000,create?1u:0u,IntPtr.Zero,create?1u:3u,0x80000080,IntPtr.Zero);
  if(h.IsInvalid){int e=Marshal.GetLastWin32Error();h.Dispose();throw new Win32Exception(e);}
  return new FileStream(h,FileAccess.ReadWrite,4096,false);
 }
 static void DeleteMarker(FileStream f){int one=1;Check(SetFileInformationByHandle(f.SafeFileHandle,4,ref one,4));}
 static void Durable(string path,string data){
  string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
  try{
   using(var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None,4096,FileOptions.WriteThrough)){
    var b=Encoding.UTF8.GetBytes(data);f.Write(b,0,b.Length);f.Flush(true);
   }
   File.Move(tmp,path);
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 static string ProofPath(string marker,string jobId){return Path.Combine(Path.GetDirectoryName(marker),"guard-proof-"+jobId+".json");}
 static string Proof(string jobId,int pid,int code){return "{\"jobId\":\""+jobId+"\",\"guardPid\":"+pid+",\"activeProcesses\":0,\"exitCode\":"+code+"}";}
 static int Reconcile(string marker){
  using(var file=OpenMarker(marker,false)){
   string raw;using(var reader=new StreamReader(file,Encoding.UTF8,false,1024,true)){raw=reader.ReadToEnd();}
   var m=System.Text.RegularExpressions.Regex.Match(raw,"^\\{\"guardPid\":([0-9]+),\"mode\":\"fail-closed-tree\",\"jobId\":\"([a-f0-9]{32})\"\\}$");
   int pid;if(!m.Success||!Int32.TryParse(m.Groups[1].Value,out pid)||pid<1)return 125;
   string id=m.Groups[2].Value,proofPath=ProofPath(marker,id);
   if(!File.Exists(proofPath))return 125;
   string proof=File.ReadAllText(proofPath);
   bool timeout=proof==Proof(id,pid,124)||proof==Proof(id,pid,125);
   if(!timeout&&proof!=Proof(id,pid,0)&&proof!=Proof(id,pid,1))return 125;
   if(timeout){
    string aborted=Path.Combine(Path.GetDirectoryName(marker),"guard-aborted.json");
    if(File.Exists(aborted)){if(File.ReadAllText(aborted)!=proof)return 125;}else Durable(aborted,proof);
   }
   DeleteMarker(file);return 0;
  }
 }
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr h,uint millis);
 static string ReadyRecord(int guardPid,string id,int witnessPid){return Marker(guardPid,id).TrimEnd('}')+",\"witnessPid\":"+witnessPid+"}";}
 static string ReadyPath(string marker,string jobId){return Path.Combine(Path.GetDirectoryName(marker),"guard-witness-"+jobId+".ready");}
 static string Marker(int pid,string id){return "{\"guardPid\":"+pid+",\"mode\":\"fail-closed-tree\",\"jobId\":\""+id+"\"}";}
 static string ReadMarker(string marker){
  using(var f=new FileStream(marker,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
  using(var reader=new StreamReader(f))return reader.ReadToEnd();
 }
 static int Watch(string marker,string id,int pid){
  if(!System.Text.RegularExpressions.Regex.IsMatch(id,"^[a-f0-9]{32}$")||pid<1||ReadMarker(marker)!=Marker(pid,id))return 125;
  IntPtr guard=IntPtr.Zero,job=IntPtr.Zero;
  try{
   guard=OpenProcess(0x00100000,false,pid);Check(guard!=IntPtr.Zero);
   job=OpenJobObject(12,false,"Local\\PGFreeFirst-"+id);Check(job!=IntPtr.Zero);
   if(WaitForSingleObject(guard,0)!=258)return 125;
   Durable(ReadyPath(marker,id),ReadyRecord(pid,id,Process.GetCurrentProcess().Id));
   if(WaitForSingleObject(guard,0xffffffff)!=0)return 125;
   if(Active(job)>0)Check(TerminateJobObject(job,125));
   var timer=Stopwatch.StartNew();
   while(Active(job)>0){if(timer.ElapsedMilliseconds>5000)return 125;Thread.Sleep(25);}
   string proof=ProofPath(marker,id);
   if(File.Exists(proof))return 0;
   if(!File.Exists(marker)||ReadMarker(marker)!=Marker(pid,id))return 125;
   Durable(proof,Proof(id,pid,125));return 0;
  }finally{if(job!=IntPtr.Zero)CloseHandle(job);if(guard!=IntPtr.Zero)CloseHandle(guard);}
 }
 static void StartWitness(string marker,string id){
  int pid=Process.GetCurrentProcess().Id;
  var info=new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,"--watch "+Quote(marker)+" "+id+" "+pid);
  info.UseShellExecute=false;info.CreateNoWindow=true;
  using(var child=Process.Start(info)){
   if(child==null)throw new Exception("witness launch failed");
   var timer=Stopwatch.StartNew();
   while(!File.Exists(ReadyPath(marker,id))){
    if(child.HasExited||timer.ElapsedMilliseconds>4000)throw new Exception("witness not ready");
    Thread.Sleep(20);
   }
   if(child.HasExited||File.ReadAllText(ReadyPath(marker,id))!=ReadyRecord(pid,id,child.Id))throw new Exception("witness invalid");
  }
 }
 static int Main(string[] args){
  if(args.Length==4&&args[0]=="--watch"){try{return Watch(args[1],args[2],Int32.Parse(args[3]));}catch{return 125;}}
  if(args.Length==2&&args[0]=="--reconcile"){try{return Reconcile(args[1]);}catch{return 125;}}
  if(args.Length==2&&args[0]=="--verify"){try{return Verify(args[1]);}catch{return 125;}}
  if(args.Length<3)return 125;
  string marker=args[0];
  try{
   int result;
   using(var file=OpenMarker(marker,true)){
    string jobId=Guid.NewGuid().ToString("N");
    var data=Encoding.UTF8.GetBytes("{\"guardPid\":"+Process.GetCurrentProcess().Id+",\"mode\":\"fail-closed-tree\",\"jobId\":\""+jobId+"\"}");
    file.Write(data,0,data.Length);file.Flush(true);
    result=Run(file,args,jobId);
    if(result==0||result==1||result==124)Durable(ProofPath(marker,jobId),Proof(jobId,Process.GetCurrentProcess().Id,result));
    if(result==0||result==1)DeleteMarker(file);
   }
   return result;
  }catch(Exception e){Console.Error.WriteLine("guard: "+e.Message);return 125;}
 }
}