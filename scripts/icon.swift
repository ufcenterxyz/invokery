import AppKit
let folder=URL(fileURLWithPath:CommandLine.arguments[1])
for size in [16,32,128,256,512] {
    for scale in [1,2] {
        let pixels=size*scale
        let s=CGFloat(pixels)
        let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:pixels,pixelsHigh:pixels,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)!
        let inset=s*0.09
        NSColor(srgbRed:1,green:0.40,blue:0.21,alpha:1).setFill()
        NSBezierPath(roundedRect:NSRect(x:inset,y:inset,width:s-2*inset,height:s-2*inset),xRadius:s*0.18,yRadius:s*0.18).fill()
        NSColor(srgbRed:0.10,green:0.09,blue:0.08,alpha:1).setStroke()
        for p:[CGFloat] in [[12,33,35],[22,23,43],[32,12,52],[42,22,39],[52,26,29]] {
            let line=NSBezierPath()
            let f=(s-2*inset)/64
            line.move(to:NSPoint(x:inset+p[0]*f,y:s-inset-p[1]*f))
            line.line(to:NSPoint(x:inset+p[0]*f,y:s-inset-p[2]*f))
            line.lineCapStyle = .round
            line.lineWidth=f*6.2
            line.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        let file="icon_\(size)x\(size)"+(scale==2 ? "@2x":"")+".png"
        try rep.representation(using:.png,properties:[:])!.write(to:folder.appendingPathComponent(file))
    }
}
