import java.awt.*;
import java.awt.event.*;
import java.io.*;
import java.net.URI;
import java.nio.file.*;
import java.util.Arrays;
import javax.swing.*;

public final class ZinccDesktop {
    final JFrame frame = new JFrame("Zincc Desktop");
    final JTextField server = new JTextField("http://127.0.0.1:8080", 28);
    final JPasswordField code = new JPasswordField(28);
    final JLabel status = new JLabel("Disconnected");
    final JButton pair = new JButton("Select a folder and pair");
    final JComboBox<String> grant = new JComboBox<>();
    final Path runner;
    Process process;
    PrintWriter input;

    ZinccDesktop(Path runner) { this.runner = runner; }

    static URI origin(String text) {
        var u = URI.create(text.trim());
        if (u.getHost()==null || u.getUserInfo()!=null || u.getQuery()!=null || u.getFragment()!=null ||
            !(u.getPath().isEmpty() || u.getPath().equals("/")) ||
            !("https".equals(u.getScheme()) || ("http".equals(u.getScheme()) && java.util.Set.of("localhost","127.0.0.1","[::1]").contains(u.getHost()))))
            throw new IllegalArgumentException("Use a secure server origin or local loopback.");
        return u;
    }
    void open() {
        try { Desktop.getDesktop().browse(origin(server.getText()).resolve("/workbench/")); }
        catch(Exception e) { status.setText("Could not open the workbench. Check the server address."); }
    }
    void command(String value) {
        if (input!=null && process.isAlive()) {
            input.println(value);
            status.setText(switch(value){case "pause"->"Pause requested";case "resume"->"Resume requested";default->"Disconnecting";});
        }
    }
    static Path nodeBinary() throws IOException {
        String binary = System.getProperty("os.name").startsWith("Windows") ? "node.exe" : "node";
        for (String directory : System.getenv().getOrDefault("PATH", "").split(File.pathSeparator)) {
            Path parent = Path.of(directory);
            if (parent.isAbsolute()) {
                Path path = parent.resolve(binary);
                if (Files.isRegularFile(path) && Files.isExecutable(path)) return path.toRealPath();
            }
        }
        throw new IOException("Node executable unavailable");
    }
    void pair() {
        char[] secret=code.getPassword();
        try {
            if(process!=null && process.isAlive()) return;
            URI target=origin(server.getText());
            if(!new String(secret).matches("[0-9a-fA-F-]{36}(\\.[0-9a-fA-F-]{36}){2}\\.[A-Za-z0-9_-]{43}"))
                throw new IllegalArgumentException("Enter a fresh pairing code from Customer runners.");
            var chooser=new JFileChooser();
            chooser.setFileSelectionMode(JFileChooser.DIRECTORIES_ONLY);
            chooser.setDialogTitle("Choose the folder this runner may use");
            if(chooser.showOpenDialog(frame)!=JFileChooser.APPROVE_OPTION) return;
            boolean paint=grant.getSelectedIndex()==1;
            var dir=chooser.getSelectedFile().toPath().toRealPath();
            String summary=(paint?"Draw new images with Paint in ":"Count top-level files in ")+dir+"\nServer: "+target;
            if(JOptionPane.showConfirmDialog(frame,summary,"Grant device access",JOptionPane.OK_CANCEL_OPTION)!=JOptionPane.OK_OPTION)return;
            var builder=new ProcessBuilder(nodeBinary().toString(),runner.toString(),"--server",target.toString(),paint?"--paint":"--folder",dir.toString())
                .redirectErrorStream(true);
            builder.environment().remove("NODE_OPTIONS");
            builder.environment().remove("NODE_PATH");
            process=builder.start();
            var child=process;
            input=new PrintWriter(child.outputWriter(),true);
            input.println(secret);
            code.setText(""); pair.setEnabled(false);server.setEnabled(false);
            status.setText("Pairing…");
            Thread.startVirtualThread(()->{
                try(var lines=child.inputReader()){
                    String line;
                    while((line=lines.readLine())!=null){
                        String state=line.contains("Paired. Queue")?"Paired":line.contains("Verified ")?"Drawing saved and verified":
                            line.contains("Paused locally.")?"Paused locally":line.contains("Resumed locally.")?"Resumed locally":null;
                        if(state!=null)EventQueue.invokeLater(()->status.setText(state));
                    }
                } catch(IOException ignored) { }
                EventQueue.invokeLater(()->{status.setText("Disconnected. Revoke the device in Customer runners.");pair.setEnabled(true);server.setEnabled(true);});
            });
        } catch(IllegalArgumentException e){status.setText("Check the server origin and the one-time pairing code.");}
          catch(Exception e){status.setText("Could not start the runner. Check the folder and Node installation.");}
        finally {Arrays.fill(secret,'\0');}
    }
    void show(){
        grant.addItem("Count files");if(System.getProperty("os.name").startsWith("Windows"))grant.addItem("Draw in Paint");
        var panel=new JPanel();panel.setBorder(BorderFactory.createEmptyBorder(18,18,18,18));panel.setLayout(new BoxLayout(panel,BoxLayout.Y_AXIS));
        var address=new JLabel("Workbench server");address.setLabelFor(server);panel.add(address);panel.add(server);
        var browser=new JButton("Open workbench · enrol or revoke");browser.addActionListener(e->open());panel.add(browser);
        var password=new JLabel("One-time pairing code");password.setLabelFor(code);panel.add(password);panel.add(code);
        var capabilities=new JLabel("Local grant");capabilities.setLabelFor(grant);panel.add(capabilities);panel.add(grant);
        pair.addActionListener(e->pair());panel.add(pair);
        var actions=new JPanel(new FlowLayout(FlowLayout.LEADING));
        for(var cmd:new String[]{"pause","resume","quit"}){var b=new JButton(cmd.equals("quit")?"Disconnect":cmd);b.addActionListener(e->command(cmd));actions.add(b);}
        panel.add(actions);panel.add(status);frame.setContentPane(panel);frame.pack();frame.setLocationByPlatform(true);
        frame.addWindowListener(new WindowAdapter(){public void windowClosing(WindowEvent e){command("quit");if(input!=null)input.close();}});
        frame.setDefaultCloseOperation(WindowConstants.DISPOSE_ON_CLOSE);frame.setVisible(true);
    }
    public static void main(String[] args) throws Exception {
        var path=Path.of(ZinccDesktop.class.getProtectionDomain().getCodeSource().getLocation().toURI()).getParent().resolve("runner/local.mjs");
        if(args.length==1 && args[0].equals("--check")) {
            var image = new java.awt.image.BufferedImage(64, 64, java.awt.image.BufferedImage.TYPE_INT_RGB);
            var graphics = image.createGraphics();
            try { graphics.drawString("Zincc", 3, 16); } finally { graphics.dispose(); }
            if(!Files.isRegularFile(path) || !origin("http://127.0.0.1:8080").getHost().equals("127.0.0.1"))System.exit(1);
            try { origin("http://example.org"); System.exit(1); }catch(IllegalArgumentException expected){}
            return;
        }
        SwingUtilities.invokeLater(()->new ZinccDesktop(path).show());
    }
}
