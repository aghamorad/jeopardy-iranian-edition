import java.util.Properties
import java.nio.file.Files

plugins {
    id("com.android.application")
}

/* The signing key lives outside the tree, with its passwords beside it in a
   gitignored `keystore.properties`. Android refuses an unsigned package, so
   unlike the .ipa — which ships unsigned and lets the sideloader sign it — this
   one has to carry a signature of its own to be installable at all. The key is
   self-signed and is nobody's identity; it exists so that every future .apk
   signed with it is accepted as an update to the last. */
val keystoreProperties = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

/* The version is declared once, in `Web/update.js` — the file the show's own
   update check measures GitHub releases against — and read back out here rather
   than kept as a second copy. Two numbers that can drift apart is how a build
   ends up telling a player they are out of date when they are not. */
val showVersion: String = run {
    val source = rootProject.file("../Web/update.js")
    check(source.exists()) { "Missing ${source.path} — the show's version lives there." }
    val declaration = source.readLines().firstOrNull { it.trimStart().startsWith("var VERSION =") }
        ?: error("No `var VERSION` in ${source.path}")
    Regex("'([0-9][0-9.]*)'").find(declaration)?.groupValues?.get(1)
        ?: error("Could not read the version out of ${source.path}")
}

android {
    namespace = "com.morad.jeopardy"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.morad.jeopardy"
        minSdk = 24
        targetSdk = 34
        // Both read out of `Web/update.js` above, the same source the Mac and iOS
        // builds take theirs from, so the three apps never disagree about which
        // one is newer. A sideloader compares versionCode to decide whether an
        // .apk is an update, so it has to move forward every release — which the
        // dots-dropped form does and a hand-typed number eventually will not.
        val versionParts = showVersion.split(".").map { it.toInt() }
        versionCode = versionParts[0] * 1000 + (versionParts.getOrNull(1) ?: 0) * 100 + (versionParts.getOrNull(2) ?: 0)
        versionName = showVersion
    }

    signingConfigs {
        create("release") {
            val store = rootProject.file(keystoreProperties.getProperty("storeFile") ?: "keystore/jeopardy.jks")
            if (store.exists()) {
                storeFile = store
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // The web tree is the app; shrinking would only be shrinking an asset
            // folder and a one-file Activity.
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

/* The show, staged verbatim — the same contract `build_ipa.sh` enforces with
   `ditto` and then verifies with a `diff -rq`. `Sync` rather than `Copy` so a
   file deleted from `Web/` is deleted here too instead of lingering in the
   bundle as a stale asset nothing can reach.

   Staged into the module rather than pointed at `../../Web` through
   `assets.srcDirs` because the loader addresses the tree as `/assets/Web/…`,
   the same shape the iOS and macOS bundles carry. */
val stageWeb by tasks.registering(Sync::class) {
    from(rootProject.file("../Web"))
    into(layout.projectDirectory.dir("src/main/assets/Web"))
    exclude("**/.DS_Store")
}

// A release that shipped a stale or half-copied Web tree is the one failure mode
// worth blocking on, so the check is a real one: the two trees have to agree.
val verifyWeb by tasks.registering {
    dependsOn(stageWeb)
    val source = rootProject.file("../Web")
    val staged = layout.projectDirectory.dir("src/main/assets/Web").asFile
    doLast {
        require(source.resolve("index.html").isFile) { "Web/index.html is missing" }
        for (required in listOf("data/clues.js", "data/clues_fa.js", "i18n.js", "app.js")) {
            require(staged.resolve(required).isFile) { "staged Web tree is missing $required" }
        }
        project.exec { commandLine("python3", rootProject.file("../Tools/ship_guard.py").absolutePath, "compare", staged.absolutePath) }
        val expected = source.walkTopDown().filter { it.isFile && it.name != ".DS_Store" }
            .map { it.relativeTo(source).path }.toSet()
        val actual = staged.walkTopDown().filter { it.isFile && it.name != ".DS_Store" }
            .map { it.relativeTo(staged).path }.toSet()
        val changed = (expected intersect actual).filter { Files.mismatch(source.resolve(it).toPath(), staged.resolve(it).toPath()) != -1L }
        require(changed.isEmpty()) { "staged Web file bytes differ: ${changed.take(5)}" }
        val missing = expected - actual
        val extra = actual - expected
        require(missing.isEmpty() && extra.isEmpty()) {
            "staged Web tree drifted from source; missing=${missing.take(5)} extra=${extra.take(5)}"
        }
    }
}

tasks.named("preBuild") { dependsOn(verifyWeb) }

dependencies {
    // `WebViewAssetLoader`: serves the staged tree from
    // `https://appassets.androidplatform.net/` rather than `file:///android_asset/`.
    // The game keeps its language and edition choices in `localStorage`, and a
    // `file://` origin is opaque enough that WebView will not promise to keep them.
    // A real https origin behaves the way the web build was written to behave.
    implementation("androidx.webkit:webkit:1.11.0")
}
