import AppKit
let image = NSImage(size:NSSize(width:1024,height:1024))
image.lockFocus()
NSColor(srgbRed:0.071,green:0.106,blue:0.161,alpha:1).setFill()
NSRect(x:0,y:0,width:1024,height:1024).fill()
NSColor(srgbRed:0.718,green:0.89,blue:0.416,alpha:1).setFill()
let path = NSBezierPath()
let coords:[[CGFloat]] = [[56,59],[88,59],[88,120],[138,59],[178,59],[117,131],[182,198],[137,198],[88,144],[88,198],[56,198]]
for (i,p) in coords.enumerated() {
 let point = NSPoint(x:p[0]*4,y:1024-p[1]*4)
 if i==0 {path.move(to:point)} else {path.line(to:point)}
}
path.close()
path.fill()
image.unlockFocus()
let rgb = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1024,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rgb)
image.draw(in:NSRect(x:0,y:0,width:1024,height:1024))
NSGraphicsContext.restoreGraphicsState()
try rgb.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"App/Assets.xcassets/AppIcon.appiconset/Icon.png"))
