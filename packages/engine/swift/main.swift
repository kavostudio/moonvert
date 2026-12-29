import Foundation

let args = CommandLine.arguments
guard args.count >= 5, args[1] == "pdf" else { exit(1) }
let file = URL(fileURLWithPath: args[3])
do {
    switch args[2] {
    case "pages" where args.count == 5:
        try editPages(source: URL(fileURLWithPath: args[4]), directory: file)
    case "export" where args.count == 8:
        guard let dpi = Int(args[6]), [72, 144, 300].contains(dpi) else { exit(1) }
        try exportPDF(source: URL(fileURLWithPath: args[4]), directory: file, format: args[5], dpi: dpi, selection: args[7])
    case "compress" where args.count == 6:
        try compressPDF(source: URL(fileURLWithPath: args[4]), output: file, setting: args[5])
    case "preview" where args.count == 5:
        guard let index = Int(args[4]), index >= 0 else { exit(1) }
        try previewPage(source: file, index: index)
    case "merge":
        try mergePDF(sources: args.dropFirst(4).map { URL(fileURLWithPath: $0) }, output: file)
    default:
        exit(1)
    }
} catch let error as PDFError {
    exit(error.rawValue)
} catch {
    exit(1)
}
