#import <Cocoa/Cocoa.h>

// The Finder app owns the service pipe. Closing it also releases the two model workers.
@interface StudyApp : NSObject <NSApplicationDelegate>
@property(nonatomic,strong) NSTask *service;
@property(nonatomic,strong) NSPipe *input;
@property(nonatomic) BOOL stopping;
@end

@implementation StudyApp
- (BOOL)start:(BOOL)headless error:(NSError **)error {
    NSURL *root = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"App"];
#if defined(__arm64__)
    NSString *node = @"Runtime/arm64/node";
#else
    NSString *node = @"Runtime/x64/node";
#endif
    self.input = [NSPipe pipe];
    self.service = [[NSTask alloc] init];
    self.service.executableURL = [root URLByAppendingPathComponent:node];
    self.service.currentDirectoryURL = root;
    self.service.standardInput = self.input;
    self.service.arguments = headless ?
        @[@"Standalone/server.cjs", @"--mac-launch", @"--headless"] :
        @[@"Standalone/server.cjs", @"--mac-launch"];
    NSMutableDictionary *env = [NSProcessInfo.processInfo.environment mutableCopy];
    [env removeObjectsForKeys:@[@"NODE_OPTIONS", @"NODE_PATH", @"ELECTRON_RUN_AS_NODE", @"LLAMA_API_KEY"]];
    env[@"HF_HUB_OFFLINE"] = @"1";
    self.service.environment = env;
    if (!headless) {
        __weak StudyApp *weakSelf = self;
        self.service.terminationHandler = ^(NSTask *task) {
            dispatch_async(dispatch_get_main_queue(), ^{
                weakSelf.stopping = YES;
                if (task.terminationStatus != 0) {
                    NSAlert *alert = [[NSAlert alloc] init];
                    alert.messageText = @"GPU Study 服务未能正常运行";
                    alert.informativeText = @"请检查 18791–18794 端口、应用文件及可用内存，再重新打开。";
                    [alert runModal];
                }
                [NSApp terminate:nil];
            });
        };
    }
    return [self.service launchAndReturnError:error];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSMenu *main = [[NSMenu alloc] init];
    NSMenuItem *app = [main addItemWithTitle:@"GPU Study" action:nil keyEquivalent:@""];
    NSMenu *menu = [[NSMenu alloc] init];
    NSMenuItem *show = [menu addItemWithTitle:@"显示答题页" action:@selector(showPage:) keyEquivalent:@"o"];
    show.target = self;
    [menu addItemWithTitle:@"退出 GPU Study" action:@selector(terminate:) keyEquivalent:@"q"];
    app.submenu = menu;
    NSApp.mainMenu = main;
    NSError *error = nil;
    if (![self start:NO error:&error]) {
        [[NSAlert alertWithError:error] runModal];
        [NSApp terminate:nil];
    }
}
- (void)showPage:(id)sender {
    if (self.service.running)
        [NSWorkspace.sharedWorkspace openURL:[NSURL URLWithString:@"http://127.0.0.1:18794/"]];
}
- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
    [self showPage:sender];
    return YES;
}
- (void)applicationWillTerminate:(NSNotification *)note {
    if (!self.stopping && self.service.running) {
        self.service.terminationHandler = nil;
        [self.input.fileHandleForWriting closeFile];
    }
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        StudyApp *delegate = [StudyApp new];
        if (argc == 2 && strcmp(argv[1], "--headless") == 0) {
            NSError *e = nil;
            if (![delegate start:YES error:&e]) { NSLog(@"%@", e); return 1; }
            [delegate.service waitUntilExit];
            return delegate.service.terminationStatus;
        }
        NSApplication *app = NSApplication.sharedApplication;
        app.delegate = delegate;
        [app run];
        return 0;
    }
}
