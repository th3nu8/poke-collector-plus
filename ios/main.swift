// Shows the bundled app and gives it a camera, location, sharing and pictures from its one server.
import CryptoKit
import UIKit
import WebKit

let agent = "PokeCollectorPlus/1.1 (iOS)"
let home = URL(string: "pokeplus://app/index.html")!

/// Serves the bundled files, plus /srv: card pictures and map pieces from the server, kept on the phone.
final class Files: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.bundleURL.appendingPathComponent("www", isDirectory: true)
    /// The only address this app fetches from, set in server.json.
    private lazy var server: String = {
        guard let d = try? Data(contentsOf: root.appendingPathComponent("server.json")), let o = try? JSONSerialization.jsonObject(with: d) as? [String: String] else { return "" }
        return o["server"] ?? ""
    }()
    private let cache: URL = {
        let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("cards", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpAdditionalHeaders = ["User-Agent": agent]
        c.timeoutIntervalForRequest = 40
        return URLSession(configuration: c, delegate: NoRedirects(), delegateQueue: .main)
    }()
    private var live = Set<ObjectIdentifier>() // touched on the main thread only

    private func answer(_ task: WKURLSchemeTask, _ code: Int, _ type: String, _ body: Data, _ cacheRule: String = "no-cache") {
        guard live.remove(ObjectIdentifier(task)) != nil, let url = task.request.url else { return }
        let head = ["Content-Type": type, "Content-Length": String(body.count), "Cache-Control": cacheRule]
        task.didReceive(HTTPURLResponse(url: url, statusCode: code, httpVersion: "HTTP/1.1", headerFields: head)!)
        task.didReceive(body)
        task.didFinish()
    }

    private func kind(_ d: Data) -> String {
        switch d.first { case 0x89: return "image/png"; case 0xff: return "image/jpeg"; default: return "image/webp" }
    }

    private func type(_ ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json"
        case "woff2": return "font/woff2"
        case "svg": return "image/svg+xml"
        default: return "text/plain; charset=utf-8"
        }
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        live.insert(ObjectIdentifier(task))
        guard let url = task.request.url, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return answer(task, 404, "text/plain", Data()) }
        if url.path == "/srv" {
            let q = parts.queryItems ?? []
            guard let path = q.first(where: { $0.name == "p" })?.value, let token = q.first(where: { $0.name == "t" })?.value,
                  path.range(of: "^/(img|tile)/[A-Za-z0-9%~_./:!-]{1,200}$", options: .regularExpression) != nil, !path.contains(".."),
                  token.range(of: "^[A-Za-z0-9_-]{20,100}$", options: .regularExpression) != nil, let to = URL(string: server + path) else { return answer(task, 403, "text/plain", Data()) }
            let name = SHA256.hash(data: Data(path.utf8)).map { String(format: "%02x", $0) }.joined()
            let file = cache.appendingPathComponent(name)
            let saved = try? Data(contentsOf: file)
            let made = (try? FileManager.default.attributesOfItem(atPath: file.path)[.modificationDate]) as? Date ?? .distantPast
            if let saved = saved, !path.hasPrefix("/tile/") || Date().timeIntervalSince(made) < 604_800 { return answer(task, 200, kind(saved), saved, "max-age=604800") }
            var ask = URLRequest(url: to)
            ask.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            session.dataTask(with: ask) { [weak self] body, response, _ in
                guard let self = self else { return }
                if let body = body, (response as? HTTPURLResponse)?.statusCode == 200, body.count < 6_000_000 {
                    try? body.write(to: file, options: .atomic)
                    return self.answer(task, 200, self.kind(body), body, "max-age=604800")
                }
                if let saved = saved { return self.answer(task, 200, self.kind(saved), saved, "no-store") }
                self.answer(task, 404, "text/plain", Data(), "no-store")
            }.resume()
            return
        }
        let path = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
        let file = root.appendingPathComponent(path).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/"), let body = try? Data(contentsOf: file) else { return answer(task, 404, "text/plain", Data()) }
        answer(task, 200, type(file.pathExtension), body)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { live.remove(ObjectIdentifier(task)) }
}

final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler done: @escaping (URLRequest?) -> Void) { done(nil) }
}

final class Screen: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private var web: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        let ground = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.09, green: 0.067, blue: 0.071, alpha: 1) : .white }
        view.backgroundColor = ground
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(Files(), forURLScheme: "pokeplus")
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        c.userContentController.add(self, name: "share")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = ground
        web.scrollView.backgroundColor = ground
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        web.load(URLRequest(url: home))
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return done(.cancel) }
        if url.scheme == "pokeplus" || url.scheme == "blob" || url.scheme == "about" { return done(.allow) }
        if url.scheme == "https" || url.scheme == "tel" { UIApplication.shared.open(url) }
        done(.cancel)
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" || url.scheme == "tel" { UIApplication.shared.open(url) }
        return nil
    }

    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler done: @escaping (WKPermissionDecision) -> Void) {
        done(type == .camera && origin.protocol == "pokeplus" ? .grant : .deny)
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.load(URLRequest(url: home)) }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let o = m.body as? [String: String], let name = o["name"], let text = o["data"], let bytes = Data(base64Encoded: text) else { return }
        let safe = name.replacingOccurrences(of: "/", with: "_")
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(safe)
        guard (try? bytes.write(to: file, options: .atomic)) != nil else { return }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        present(sheet, animated: true)
    }
}

final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ a: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = Screen()
        window?.makeKeyAndVisible()
        return true
    }
}

UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
