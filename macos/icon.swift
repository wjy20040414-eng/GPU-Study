import AppKit
let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for pts in [16,32,128,256,512] {
    for scale in [1,2] {
        let n = pts*scale
        let rep = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:n, pixelsHigh:n, bitsPerSample:8,
            samplesPerPixel:4, hasAlpha:true, isPlanar:false, colorSpaceName:.deviceRGB, bytesPerRow:0, bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rep)
        let s = CGFloat(n)/1024
        let transform = NSAffineTransform()
        transform.scale(by:s)
        transform.concat()
        let bg = NSBezierPath(roundedRect:NSRect(x:64,y:64,width:896,height:896),xRadius:205,yRadius:205)
        let top=NSColor(srgbRed:0.11,green:0.56,blue:0.42,alpha:1)
        let bottom=NSColor(srgbRed:0.03,green:0.29,blue:0.25,alpha:1)
        NSGradient(starting:bottom,ending:top)!.draw(in:bg,angle:90)
        NSColor.white.setFill()
        for (x,y) in [(228,548),(548,548),(228,228)] {
            NSBezierPath(roundedRect:NSRect(x:CGFloat(x),y:CGFloat(y),width:248,height:248),xRadius:36,yRadius:36).fill()
        }
        NSColor(srgbRed:0.72,green:0.92,blue:0.49,alpha:1).setFill()
        NSBezierPath(ovalIn:NSRect(x:548,y:228,width:248,height:248)).fill()
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale==1 ? "" : "@2x"
        let file = folder.appendingPathComponent("icon_\(pts)x\(pts)\(suffix).png")
        try rep.representation(using:.png,properties:[:])!.write(to:file)
    }
}
