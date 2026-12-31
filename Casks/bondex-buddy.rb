cask "bondex-buddy" do
  version "0.2.0"
  sha256 "36cb4af9c2bbd0e9ad423827bf467af2217cac06600f7a7b5339275268152f73"

  url "https://github.com/RithyBondeth/Bondex-Buddy/releases/download/v#{version}/Bondex.Buddy.dmg"
  name "Bondex Buddy"
  desc "Animated pixel desktop companions, 6-tab developer pocket, and local AI agent bridge"
  homepage "https://bondex-buddy.vercel.app"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on arch: :arm64

  app "Bondex Buddy.app"

  zap trash: [
    "~/Library/Application Support/com.bondexbuddy.tinydeskspirit",
    "~/Library/Caches/com.bondexbuddy.tinydeskspirit",
    "~/Library/Preferences/com.bondexbuddy.tinydeskspirit.plist",
    "~/Library/WebKit/com.bondexbuddy.tinydeskspirit",
  ]

  caveats <<~EOS
    Bondex Buddy is currently ad-hoc signed (not yet Apple notarized).
    If macOS blocks the first launch, allow it in System Settings -> Privacy & Security, or run:
      xattr -dr com.apple.quarantine "/Applications/Bondex Buddy.app"
  EOS
end
