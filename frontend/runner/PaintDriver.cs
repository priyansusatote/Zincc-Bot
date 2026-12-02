using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Automation;

namespace Zincc {
    // Windows 11 Paint. Each job owns a blank document and one expiring input lease.
    public static class PaintDriver {
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flag);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value);
        [DllImport("user32.dll")] static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr info);
                [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int command);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        static IntPtr LocateDocument() {
            foreach(var process in Process.GetProcessesByName("mspaint")) using(process) {
                var matches=AutomationElement.RootElement.FindAll(TreeScope.Children,
                    new PropertyCondition(AutomationElement.ProcessIdProperty,process.Id));
                foreach(AutomationElement el in matches)
                    if(el.Current.Name.IndexOf(name,StringComparison.OrdinalIgnoreCase)>=0)
                        return new IntPtr(el.Current.NativeWindowHandle);
            }
            return IntPtr.Zero;
        }
        static long heartbeat;
        static volatile bool disconnected;
        static IntPtr window;
        static AutomationElement root, canvas;
        static System.Windows.Rect bounds;
        static string name, output;
        static Point last;
        static bool tracking;
        static readonly int[][] strokes = {
            new[]{30,99,38,86,68,81,90,57,147,57,170,78,203,83,220,96,220,108,204,110},
            new[]{174,110,88,110}, new[]{57,110,30,107,30,99},
            new[]{79,81,94,63,116,63,116,81,79,81},new[]{123,63,144,63,159,81,123,81,123,63},
            new[]{58,108,61,99,69,94,78,95,85,101,87,109,83,118,75,122,65,120,59,114,58,108},
            new[]{175,108,179,99,187,95,197,96,203,103,204,112,199,119,190,122,181,119,175,112,175,108}
        };
        static void Lease() {
            if(disconnected || (Stopwatch.GetTimestamp()-Interlocked.Read(ref heartbeat))/(double)Stopwatch.Frequency > 2.5 ||
                (GetAsyncKeyState(27)&0x8001)!=0) throw new IOException("Paint lease ended or Escape was pressed.");
        }
        static void CheckPath(string path) {
            for(var dir = new DirectoryInfo(path); dir!=null; dir=dir.Parent)
                if(!dir.Exists || (dir.Attributes & FileAttributes.ReparsePoint)!=0) throw new IOException("Paint folder grant changed.");
        }
        static AutomationElement Find(AutomationProperty property, string value) {
            var element=root.FindFirst(TreeScope.Descendants,new PropertyCondition(property,value));
            if(element==null || element.Current.IsOffscreen) throw new IOException("Paint control unavailable: "+value);
            return element;
        }
        static void Guard() {
            Lease();
            if(GetForegroundWindow()!=window || root.Current.Name.IndexOf(name,StringComparison.OrdinalIgnoreCase)<0 ||
                canvas.Current.BoundingRectangle!=bounds) throw new IOException("Paint focus, document or canvas changed.");
            Point cursor;
            if(tracking && (!GetCursorPos(out cursor) || cursor!=last)) throw new IOException("Local user took control.");
        }
        static void Move(int x,int y) {
            Guard();
            var point=new Point((int)(bounds.Left+(x+0.5)*bounds.Width/256),(int)(bounds.Top+(y+0.5)*bounds.Height/160));
            if(GetAncestor(WindowFromPoint(point),2)!=window) throw new IOException("Paint canvas is covered.");
            int left=GetSystemMetrics(76), top=GetSystemMetrics(77), width=GetSystemMetrics(78), height=GetSystemMetrics(79);
            uint absoluteX=(uint)(((point.X-left+0.5)*65536)/width);
            uint absoluteY=(uint)(((point.Y-top+0.5)*65536)/height);
            // Inject a physical pointer move so modern Paint receives intermediate pen samples.
            mouse_event(0xC001 | 0x2000,absoluteX,absoluteY,0,UIntPtr.Zero);
            last=point; tracking=true;
            Thread.Sleep(20);
            Guard();
        }
        static void Verify(string file) {
            using(var image=new Bitmap(file)) {
                if(image.Width!=256 || image.Height!=160) throw new IOException("Image size changed.");
                foreach(var stroke in strokes) {
                    for(int i=0;i<stroke.Length;i+=2) {
                        bool ink=false;
                        for(int dy=-3;dy<=3;dy++) for(int dx=-3;dx<=3;dx++)
                            if(image.GetPixel(stroke[i]+dx,stroke[i+1]+dy).GetBrightness()<0.8) ink=true;
                        if(!ink) throw new IOException("Saved image does not contain all car strokes.");
                    }
                }
                if(image.GetPixel(10,10).ToArgb()!=Color.White.ToArgb() || image.GetPixel(130,130).ToArgb()!=Color.White.ToArgb()) throw new IOException("Background verification failed.");
            }
        }
        public static void Run(string folder) {
            folder=Path.GetFullPath(folder);
            if(folder.StartsWith(@"\\") || !Environment.UserInteractive) throw new IOException("A local interactive desktop and folder are required.");
            CheckPath(folder);
            var reader=new Thread(delegate() {
                while(Console.ReadLine()=="lease") Interlocked.Exchange(ref heartbeat,Stopwatch.GetTimestamp());
                disconnected=true;
            });
            reader.IsBackground=true;reader.Start();
            for(int i=0;i<20 && Interlocked.Read(ref heartbeat)==0;i++)Thread.Sleep(25);
            Lease();
            using(var mutex=new Mutex(false,@"Local\ZinccPaintInput")) {
                if(!mutex.WaitOne(0))throw new IOException("Another device job owns the desktop.");
                try { Draw(folder); } finally { mutex.ReleaseMutex(); }
            }
        }
        static void Draw(string folder) {
            SetThreadDpiAwarenessContext(new IntPtr(-4));
            name="zincc-car-"+Guid.NewGuid().ToString("N");
            output=Path.Combine(folder,name+".png");
            using(var blank=new Bitmap(256,160))
            using(var brush=Graphics.FromImage(blank))
            using(var file=new FileStream(output,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                brush.Clear(Color.White);blank.Save(file,ImageFormat.Png);
            }
            // The packaged Windows alias is fixed locally. The broker supplies no executable or arguments.
            var paint=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Microsoft\WindowsApps\mspaint.exe");
            Process.Start(new ProcessStartInfo(paint,"\""+output+"\""){UseShellExecute=false});
            for(int i=0;i<100;i++) {
                Lease();
                // A Paint process can own several documents. Resolve this one by its unique title.
                if(window==IntPtr.Zero) {
                    window=LocateDocument();
                    if(window!=IntPtr.Zero && GetForegroundWindow()!=window) SetForegroundWindow(window);
                }
                if(window!=IntPtr.Zero && GetForegroundWindow()==window) break;
                Thread.Sleep(100);
            }
            if(window==IntPtr.Zero || GetForegroundWindow()!=window)throw new IOException("New Paint document is not in foreground.");
            ShowWindow(window,3);Thread.Sleep(450);Lease();
            root=AutomationElement.FromHandle(window);
            canvas=Find(AutomationElement.AutomationIdProperty,"image");
            bounds=canvas.Current.BoundingRectangle;
            if(bounds.Width<190 || bounds.Height<120 || Math.Abs(bounds.Width/bounds.Height-1.6)>0.03)throw new IOException("Unsupported Paint zoom or canvas.");
            Guard();
            var pencil=Find(AutomationElement.AutomationIdProperty,"PencilTool");
            object pattern;
            if(pencil.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)) {
                var toggle=(TogglePattern)pattern;
                if(toggle.Current.ToggleState!=ToggleState.On)toggle.Toggle();
            } else if(pencil.TryGetCurrentPattern(InvokePattern.Pattern,out pattern))((InvokePattern)pattern).Invoke();
            else if(pencil.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern))((SelectionItemPattern)pattern).Select();
            else throw new IOException("Pencil unavailable.");
            Thread.Sleep(150);
            if(canvas.Current.Name.IndexOf("Pencil",StringComparison.OrdinalIgnoreCase)<0) throw new IOException("Pencil selection unconfirmed.");
            if((GetAsyncKeyState(1)&0x8000)!=0)throw new IOException("Mouse in use.");
            foreach(var stroke in strokes){
                Move(stroke[0],stroke[1]);
                mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(35);
                try {
                    for(int i=2;i<stroke.Length;i+=2){
                        int x=stroke[i-2], y=stroke[i-1];
                        int steps=1+Math.Max(Math.Abs(stroke[i]-x),Math.Abs(stroke[i+1]-y))/5;
                        for(int k=1;k<=steps;k++) Move(x+(stroke[i]-x)*k/steps,y+(stroke[i+1]-y)*k/steps);
                    }
                } finally {mouse_event(4,0,0,0,UIntPtr.Zero);Thread.Sleep(45);}
            }
            Guard();CheckPath(folder);
            var save=Find(AutomationElement.NameProperty,"Save");
            Guard();
            ((InvokePattern)save.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
            for(int i=0;i<30;i++){
                Lease();CheckPath(folder);
                if((File.GetAttributes(output)&FileAttributes.ReparsePoint)!=0) throw new IOException("Output grant changed.");
                try { Verify(output); Console.WriteLine("Verified "+output);return; }
                catch(IOException){if(i==29)throw;}
                catch(ArgumentException){if(i==29)throw new IOException("Paint did not finish saving a readable image.");}
                Thread.Sleep(100);
            }
        }
    }
}
