import Foundation
import Darwin

@main struct QuestionIndexFixture {
    static func check(_ condition: @autoclosure () -> Bool, line: Int = #line) {
        if !condition() { print("FAIL fixture assertion line \(line)"); exit(1) }
    }
    static func sample() -> (Double, Double, Double) {
        var usage = rusage()
        check(getrusage(RUSAGE_SELF, &usage) == 0)
        let cpu = Double(usage.ru_utime.tv_sec + usage.ru_stime.tv_sec) +
          Double(usage.ru_utime.tv_usec + usage.ru_stime.tv_usec) / 1e6
        var info = rusage_info_v4()
        let rc = withUnsafeMutablePointer(to: &info) {
          $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) {
            proc_pid_rusage(getpid(), RUSAGE_INFO_V4, $0)
          }
        }
        check(rc == 0)
        return (cpu, Double(info.ri_phys_footprint)/1048576, Double(info.ri_lifetime_max_phys_footprint)/1048576)
    }
    static func main() throws {
        setbuf(stdout, nil)
        guard let isolatedRoot = ProcessInfo.processInfo.environment["GENIUS_FIXTURE_ROOT"] else { exit(1) }
        let cwd = URL(fileURLWithPath: isolatedRoot, isDirectory:true).standardizedFileURL
        check(cwd.lastPathComponent.hasPrefix("genius-bank-fixture."))
        check(FileManager.default.changeCurrentDirectoryPath(cwd.path))
        let bankDir = cwd.appendingPathComponent("QuestionBank"), persianDir = cwd.appendingPathComponent("App/Resources")
        try FileManager.default.createDirectory(at: bankDir, withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: persianDir, withIntermediateDirectories: true)
        let file = bankDir.appendingPathComponent("verified_clues.json")
        let encoder = JSONEncoder()
        func clue(_ id: String, _ category: String, _ round: GameRound, _ value: Int) -> Clue {
            Clue(id:id, language:"en", category:category, historicalPeriod:"Invented", theme:"Fixture", difficulty:.standard, value:value, round:round,
                 clueText:"Invented question "+id, canonicalAnswer:"Invented answer "+id, acceptedAliases:[], partialAnswers:[], specificityPrompt:nil,
                 options:["A","B","C","D"],correctOptionIndex:1,distractorRationales:[],explanation:"Invented explanation",
                 sourceId:"fixture",bookTitle:"Invented book",author:"Fixture",chapter:"A",page:1,supportingPassage:"",evidenceType:.establishedFact,confidence:1,editorialValidationStatus:"fixture",hostReactions:HostReactions(correctGeneric:"OK",wrongGeneric:"No"))
        }
        var rows:[Clue]=[]
        for i in 0..<600 {
            let category=String(format:"Invented Category %03d",i)
            for (r, values) in [(GameRound.single,[200,400,600,800,1000]),(.double,[400,800,1200,1600,2000])] {
                for value in values { rows.append(clue("\(i)-\(r.rawValue)-\(value)", category, r, value)) }
            }
        }
        for i in 0..<51 { rows.append(clue("final-\(i)", "Invented Final", .final, 0)) }
        rows.append(clue("case-alias", "INVENTED CATEGORY 000", .single, 1200))
        rows.append(clue("fa", "دستهٔ آزمایشی", .single, 200))
        try encoder.encode(rows).write(to:file)
        let copy = ["0-single-200": PersianClueCopy(clueText:"پرسش ساختگی",canonicalAnswer:"پاسخ ساختگی",options:["۱","۲","۳","۴"],explanation:"توضیح",specificityPrompt:nil)]
        try encoder.encode(copy).write(to:persianDir.appendingPathComponent("persian_clues.json"))
        let start=sample(), a=ProcessInfo.processInfo.systemUptime
        let bank=QuestionBank()
        let b=sample();print(String(format:"load_ms %.3f cpu_ms %.3f physical %.3fMiB", (ProcessInfo.processInfo.systemUptime-a)*1000,(b.0-start.0)*1000,b.1))
        check(bank.allClues.count == 6053)
        let builder=BoardBuilder(questionBank:bank)
        var checksum=0, periods:[[Double]]=[]
        for cycle in 1...4 {
            let before=sample(), t=ProcessInfo.processInfo.systemUptime
            for _ in 0..<6 {
                for round in [GameRound.single,.double] {
                    let board=builder.buildBoard(language:.persian,round:round,randomize:false)
                    check(board.categories.count==6 && board.slots.count==30)
                    let expected = round == .single ? ["INVENTED CATEGORY 000"] + (0..<5).map{String(format:"Invented Category %03d",$0)} : (0..<6).map{String(format:"Invented Category %03d",$0)}
                    if board.categories != expected { print("actual \(board.categories) expected \(expected)") };check(board.categories==expected)
                    checksum += board.slots.reduce(0){$0+$1.value}
                }
            }
            let after=sample(), elapsed=(ProcessInfo.processInfo.systemUptime-t)*1000
            periods.append([elapsed,(after.0-before.0)*1000])
            print(String(format:"cycle %d wall %.3fms cpu %.3fms physical %.3fMiB peak %.3fMiB checksum %lld",cycle,elapsed,(after.0-before.0)*1000,after.1,after.2,Int64(checksum)))
        }
        for round in [GameRound.single,.double] {
            let board = builder.buildBoard(language:.english,round:round,randomize:false)
            let values = round == .double ? [400,800,1200,1600,2000] : [200,400,600,800,1000]
            for slot in board.slots {
                let byCategory = rows.filter { $0.category.lowercased()==slot.category.lowercased() && $0.round==round }
                let expected = byCategory.first { $0.value==values[slot.valueIndex] }!
                check(slot.clue.id==expected.id && slot.clue.options==expected.options && slot.clue.correctOptionIndex==expected.correctOptionIndex)
            }
        }
        let query = bank.getClues(forCategory:"inVented category 000")
        check(query.map(\.id)==rows.filter{$0.category.lowercased()=="invented category 000"}.map(\.id))
        check(bank.clues(for:"INVENTED CATEGORY 000",round:.single).count==6)
        check(bank.getClues(forCategory:"دستهٔ آزمایشی").map(\.id)==["fa"])
        check(bank.localized(rows[0],language:.persian).clueText=="پرسش ساختگی")
        for _ in 0..<10 {check(bank.randomFinalClue()?.round == .final)}
        let newRows=[clue("new","Replaced",.single,200)]
        try encoder.encode(newRows).write(to:file)
        bank.reloadClues()
        check(bank.availableCategories==["Replaced"] && bank.categories(for:.double).isEmpty)
        check(bank.getClues(forCategory:"invented category 000").isEmpty)
        check(bank.randomFinalClue()?.id=="new")
        let before=sample(), startIdle=ProcessInfo.processInfo.systemUptime
        Thread.sleep(forTimeInterval:5.1)
        let after=sample()
        print(String(format:"idle CPU %.4f%% physical %.3fMiB checksum %lld",100*(after.0-before.0)/(ProcessInfo.processInfo.systemUptime-startIdle),after.1,Int64(checksum)))
        print("PASS 6,053 synthetic rows, case/round/localization, deterministic board, reload and fallback")
    }
}
