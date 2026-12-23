import SwiftUI
import LocalAuthentication
import WebKit
import Network

@main
struct KamenZAGI: App {
    var body: some Scene { WindowGroup { Workspace() } }
}

struct Workspace: View {
    @Environment(\.scenePhase) private var phase
    @State private var unlocked = false
    @State private var busy = false
    @State private var reason = ""
    @State private var gate: LAContext?
    @State private var started = false
    @State private var backgrounded: Date?
    @StateObject private var model = BusinessBrowser()
    var body: some View {
        ZStack {
            if started {
                VStack(spacing: 0) {
                    if !model.online {
                        Text("Brez omrežja").font(.caption).frame(maxWidth: .infinity).padding(5).background(Color.yellow.opacity(0.25))
                    }
                    if model.failed {
                        VStack(spacing: 20) {
                            Text("Aplikacije ni mogoče odpreti").font(.headline)
                            Text("Za prvi zagon potrebuješ internet. Preveri povezavo in poskusi znova.")
                            Button("Poskusi znova") { model.load() }.buttonStyle(.borderedProminent)
                        }.padding().frame(maxHeight: .infinity)
                    } else {
                        WebPane(web: model.web)
                    }
                }
            }
            if !unlocked || phase != .active {
                ZStack {
                    Color(red: 0.07, green: 0.11, blue: 0.16).ignoresSafeArea()
                    VStack(spacing: 20) {
                        Image(systemName: "lock.fill").font(.largeTitle).foregroundColor(.green)
                        Text("kamenZAGI").font(.largeTitle.bold())
                        if !reason.isEmpty { Text(reason).multilineTextAlignment(.center) }
                        Button("Odkleni") { unlock() }.disabled(busy).buttonStyle(.borderedProminent)
                    }.padding().foregroundColor(.white)
                }
            }
        }
        .onAppear { if phase == .active { unlock() } }
        .onChange(of: phase) { value in
            if value != .active { model.cover() }
            if value == .active && unlocked { model.uncover() }
            if value == .background {
                backgrounded = Date()
                model.closeSensitiveSheets()
                gate?.invalidate()
                gate = nil
                busy = false
                unlocked = false
            }
            if value == .active {
                if !unlocked { unlock() }
                if let date = backgrounded, Date().timeIntervalSince(date) > 300 {
                    model.checkAfterUnlock = true
                }
                backgrounded = nil
            }
        }
    }

    private func unlock() {
        guard !busy, !unlocked else { return }
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--fixture") {
            unlocked = true; started = true; model.fixture(); return
        }
        #endif
        let ctx = LAContext()
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            reason = "Za dostop najprej nastavi kodo za odklepanje iPhona."
            return
        }
        busy = true
        gate = ctx
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Odkleni kamenZAGI") { ok, _ in
            DispatchQueue.main.async {
                guard gate === ctx else { return }
                busy = false
                gate = nil
                guard ok else { reason = "Odklepanje ni uspelo."; return }
                reason = ""
                unlocked = true
                model.uncover()
                if !started { started = true; model.load() }
                else { model.resume() }
            }
        }
    }
}

struct WebPane: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@MainActor
final class BusinessBrowser: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    static let home = URL(string: "https://davidzagi-dr.github.io/vsena-1/")!
    let web: WKWebView
    @Published var online = true
    @Published var failed = false
    private let network = NWPathMonitor()
    private var preview: WKWebView?
    private weak var curtain: UIView?
    func cover() {
        guard let host = web.window, let sheet = host.rootViewController?.presentedViewController, curtain == nil else { return }
        let shade = UIView(frame: sheet.view.bounds)
        shade.backgroundColor = .systemBackground
        shade.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        sheet.view.addSubview(shade)
        curtain = shade
    }
    func uncover() { curtain?.removeFromSuperview() }
    var checkAfterUnlock = false
    override init() {
        let config = WKWebViewConfiguration()
        config.limitsNavigationsToAppBoundDomains = true
        config.websiteDataStore = .default()
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        network.pathUpdateHandler = { [weak self] path in
            DispatchQueue.main.async {
                guard let self else { return }
                let wasOnline = self.online
                self.online = path.status == .satisfied
                if self.online && !wasOnline && self.failed { self.load() }
            }
        }
        network.start(queue: DispatchQueue(label: "si.zagorc.network"))
    }
    deinit { network.cancel() }
    func load() {
        failed = false
        web.load(URLRequest(url: Self.home, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 25))
    }
    func resume() {
        if failed && online { load() }
        else if checkAfterUnlock && online {
            web.evaluateJavaScript("window.dispatchEvent(new Event('online'))")
        }
        checkAfterUnlock = false
    }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
        if view === web { failed = true }
    }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if view === web && (error as NSError).code != NSURLErrorCancelled { failed = true }
    }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        webView(view, didFailProvisionalNavigation: navigation, withError: error)
    }
    private var presenter: UIViewController? {
        var current = web.window?.rootViewController
        while let next = current?.presentedViewController { current = next }
        return current
    }
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler reply: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { reply(.cancel); return }
        if action.targetFrame?.isMainFrame == false { reply(.allow); return }
        if url.scheme == "https", url.host == Self.home.host, url.port == nil,
           url.user == nil, url.password == nil, ["/vsena-1/", "/vsena-1/index.html"].contains(url.path(percentEncoded: true)) {
            reply(.allow); return
        }
        if url.absoluteString == "about:blank" || (view === preview && url.scheme == "blob") {
            reply(.allow); return
        }
        reply(.cancel)
        if url.host == "accounts.google.com" || url.host == "hxvwahlwcyztwzomfupy.supabase.co" {
            let alert = UIAlertController(title: "Povezava z Googlom", message: "V aplikacijo se prijavi z e-poštnim naslovom in geslom za kamenZAGI. Gmail in Drive lahko povežeš v Safariju z istim računom. Nato se vrni v aplikacijo.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Odpri Safari", style: .default) { _ in UIApplication.shared.open(Self.home) })
            alert.addAction(UIAlertAction(title: "Prekliči", style: .cancel))
            presenter?.present(alert, animated: true)
        } else if action.navigationType == .linkActivated && ["https","tel","mailto"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url)
        }
    }
    func webView(_ view: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard view === web, preview == nil, let parent = presenter,
              action.request.url == nil || action.request.url?.absoluteString == "about:blank" else { return nil }
        let sheet = UIViewController()
        let child = WKWebView(frame: .zero, configuration: configuration)
        child.uiDelegate = self; child.navigationDelegate = self
        child.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        child.frame = sheet.view.bounds
        sheet.view.addSubview(child)
        sheet.title = "Predogled"
        sheet.navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(closePreview))
        sheet.navigationItem.rightBarButtonItem = UIBarButtonItem(title: "Natisni", style: .plain, target: self, action: #selector(printPreview))
        let nav = UINavigationController(rootViewController: sheet)
        nav.isModalInPresentation = true
        preview = child
        parent.present(nav, animated: true)
        return child
    }
    func closeSensitiveSheets() {
        if preview != nil { closePreview() }
    }
    @objc private func closePreview() {
        preview?.stopLoading()
        web.window?.rootViewController?.dismiss(animated: true)
        preview = nil
    }
    @objc private func printPreview() {
        guard let child = preview else { return }
        let printController = UIPrintInteractionController.shared
        printController.printFormatter = child.viewPrintFormatter()
        printController.present(animated: true)
    }
    func webViewDidClose(_ view: WKWebView) { if view === preview { closePreview() } }
    func webView(_ view: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        guard frame.isMainFrame, let parent = presenter else { done(); return }
        let alert = UIAlertController(title: "kamenZAGI", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title:"V redu",style:.default){ _ in done() })
        parent.present(alert, animated:true)
    }
    func webView(_ view: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        guard frame.isMainFrame, let parent = presenter else { done(false); return }
        let alert = UIAlertController(title: "kamenZAGI", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title:"Potrdi",style:.default){ _ in done(true) })
        alert.addAction(UIAlertAction(title:"Prekliči",style:.cancel){ _ in done(false) })
        parent.present(alert, animated:true)
    }
    #if DEBUG && targetEnvironment(simulator)
    func fixture() {
        web.loadHTMLString("<html><body><h1>Preizkus kamenZAGI</h1></body></html>",baseURL:nil)
    }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        if ProcessInfo.processInfo.arguments.contains("--fixture"), view.url?.absoluteString == "about:blank" {
            try? "ok".write(to: FileManager.default.urls(for:.documentDirectory,in:.userDomainMask)[0].appendingPathComponent("started.txt"), atomically:true, encoding:.utf8)
        }
    }
    #endif
}
