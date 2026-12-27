// swift-tools-version: 5.9
import PackageDescription
let package = Package(name:"GeniusSilentPreview", platforms:[.macOS(.v14)],
  products:[.executable(name:"JeopardyApp",targets:["JeopardyApp"])],
  targets:[.executableTarget(name:"JeopardyApp",path:"App",exclude:["Resources"])])
