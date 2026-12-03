// Скрипт запускается только при прямом вызове, а не при импорте из теста.
export function runIfMain(moduleUrl: string, main: () => Promise<void>): void {
  if (moduleUrl !== `file://${process.argv[1]}`) return
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
