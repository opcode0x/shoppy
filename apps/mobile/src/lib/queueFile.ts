/** The native adapter is injected so storage failures can be exercised without a device. */
type FileSystem = {
  getInfoAsync: (file: string) => Promise<{ exists: boolean }>;
  readAsStringAsync: (file: string) => Promise<string>;
  writeAsStringAsync: (file: string, value: string) => Promise<void>;
  makeDirectoryAsync: (directory: string, options: { intermediates: boolean }) => Promise<void>;
  moveAsync: (options: { from: string; to: string }) => Promise<void>;
  deleteAsync: (file: string, options: { idempotent: boolean }) => Promise<void>;
};

export function createQueueFile(fs: FileSystem, directory: string, file: string, platform: string) {
  return {
    async read() {
      // Only a confirmed missing file is empty; permission and I/O errors must reach recovery.
      if (!(await fs.getInfoAsync(file)).exists) return null;
      return fs.readAsStringAsync(file);
    },
    async write(value: string) {
      await fs.makeDirectoryAsync(directory, { intermediates: true });
      if (platform === "ios") {
        // Expo 57 legacy uses Data.write(options: .atomic) on iOS.
        await fs.writeAsStringAsync(file, value);
      } else if (platform === "android") {
        // Android string writes truncate; stage beside the target, then use its native renameTo.
        // Do not use moveAsync on iOS: it deletes the destination before moving.
        const staged = `${file}.next`;
        await fs.writeAsStringAsync(staged, value);
        await fs.moveAsync({ from: staged, to: file });
      } else {
        throw new Error("Offline queue storage requires iOS or Android");
      }
    },
    async remove() {
      await fs.deleteAsync(file, { idempotent: true });
      await fs.deleteAsync(`${file}.next`, { idempotent: true });
    },
  };
}
