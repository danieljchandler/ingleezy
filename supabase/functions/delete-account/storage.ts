/**
 * Every stored file that belongs to one learner, found and removed.
 *
 * The folders are read off the app's upload paths, so a new upload path under
 * a learner's id has to be added here too:
 *
 *   avatars/<uid>/                  Settings picture
 *   meme-uploads/<uid>/             meme analyser stills
 *   tutor-audio-clips/<uid>/        a tutor lesson and the clips cut from it
 *   feedback-screenshots/<uid>/     feedback screenshots
 *   learner-audio/<uid>/            recordings given to the training set
 *   flashcard-audio/<prefix>/<uid>/ clips, tts, sentence-clips, jingles, anki-import
 *   flashcard-images/<prefix>/<uid>/ tutor, mnemonic, anki-import
 */

export interface LearnerFolder {
  bucket: string;
  folder: string;
}

const OWN_ROOT_BUCKETS = ["avatars", "meme-uploads", "tutor-audio-clips", "feedback-screenshots", "learner-audio"];
const FLASHCARD_AUDIO_PREFIXES = ["clips", "tts", "sentence-clips", "jingles", "anki-import"];
const FLASHCARD_IMAGE_PREFIXES = ["tutor", "mnemonic", "anki-import"];

/** The folders that hold `userId`'s files, and nobody else's. */
export function learnerFolders(userId: string): LearnerFolder[] {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("not a user id");
  return [
    ...OWN_ROOT_BUCKETS.map((bucket) => ({ bucket, folder: userId })),
    ...FLASHCARD_AUDIO_PREFIXES.map((p) => ({ bucket: "flashcard-audio", folder: `${p}/${userId}` })),
    ...FLASHCARD_IMAGE_PREFIXES.map((p) => ({ bucket: "flashcard-images", folder: `${p}/${userId}` })),
  ];
}

/** Stops a runaway listing; a learner with more files than this is a support case. */
const MAX_OBJECTS_PER_FOLDER = 20_000;
const PAGE = 1000;

/** The slice of a Supabase client this needs. An entry with `id: null` is a folder. */
interface StorageClient {
  storage: {
    from(bucket: string): {
      list(
        path: string,
        options: { limit: number; offset: number },
      ): Promise<{ data: Array<{ name: string; id: string | null }> | null; error: { message: string } | null }>;
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
    };
  };
}

/** Every object path under `folder`, subfolders included. */
async function listAll(db: StorageClient, bucket: string, folder: string): Promise<string[]> {
  const found: string[] = [];
  const pending = [folder];
  while (pending.length > 0) {
    const dir = pending.pop()!;
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await db.storage.from(bucket).list(dir, { limit: PAGE, offset });
      if (error) {
        // A bucket this project never made has no files to delete.
        if (/bucket not found/i.test(error.message)) return found;
        throw new Error(`list ${bucket}: ${error.message}`);
      }
      const entries = data ?? [];
      for (const entry of entries) {
        // The placeholder Supabase lists for an empty folder.
        if (entry.name === ".emptyFolderPlaceholder") continue;
        const path = `${dir}/${entry.name}`;
        if (entry.id === null) pending.push(path);
        else found.push(path);
      }
      if (found.length > MAX_OBJECTS_PER_FOLDER) throw new Error(`too many objects in ${bucket}`);
      if (entries.length < PAGE) break;
    }
  }
  return found;
}

/**
 * Removes every file in `userId`'s folders and returns how many there were.
 * Throws on the first failure, so the caller stops before deleting the account:
 * files left behind would have no owner to find them by.
 */
export async function removeLearnerFiles(db: StorageClient, userId: string): Promise<number> {
  let removed = 0;
  for (const { bucket, folder } of learnerFolders(userId)) {
    const paths = await listAll(db, bucket, folder);
    // Belt and braces: nothing outside the learner's folder is ever removed.
    const own = paths.filter((p) => p.startsWith(`${folder}/`) && !p.includes(".."));
    for (let i = 0; i < own.length; i += 100) {
      const { error } = await db.storage.from(bucket).remove(own.slice(i, i + 100));
      if (error) throw new Error(`remove from ${bucket}: ${error.message}`);
    }
    removed += own.length;
  }
  return removed;
}
