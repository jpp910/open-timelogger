import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

// The private bucket of the backups (any S3-compatible one).

export type BackupStore = {
  putFile(key: string, path: string): Promise<void>;
  getFile(key: string, path: string): Promise<void>;
  putText(key: string, text: string): Promise<void>;
  getText(key: string): Promise<string>;
  list(prefix: string): Promise<string[]>;
  remove(keys: string[]): Promise<void>;
};

/** Null when the bucket is not configured (development). */
export function backupStore(env: NodeJS.ProcessEnv = process.env): BackupStore | null {
  const Bucket = env.BACKUP_S3_BUCKET;
  if (!Bucket) return null;
  const client = new S3Client({
    region: env.BACKUP_S3_REGION || "auto",
    endpoint: env.BACKUP_S3_ENDPOINT || undefined,
    forcePathStyle: env.BACKUP_S3_FORCE_PATH_STYLE === "true",
    credentials: {
      accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY ?? "",
    },
  });
  const body = async (Key: string) => {
    const object = await client.send(new GetObjectCommand({ Bucket, Key }));
    if (!object.Body) throw new Error(`Empty file in the bucket: ${Key}`);
    return object.Body;
  };
  return {
    async putFile(Key, path) {
      const { size } = await stat(path);
      await client.send(
        new PutObjectCommand({ Bucket, Key, Body: createReadStream(path), ContentLength: size }),
      );
    },
    async getFile(key, path) {
      await pipeline((await body(key)) as Readable, createWriteStream(path));
    },
    async putText(Key, text) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body: text }));
    },
    getText: async (key) => (await body(key)).transformToString(),
    async list(Prefix) {
      const keys: string[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }),
        );
        for (const o of page.Contents ?? []) if (o.Key) keys.push(o.Key);
        ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (ContinuationToken);
      return keys;
    },
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 1000) {
        const Objects = keys.slice(i, i + 1000).map((Key) => ({ Key }));
        const result = await client.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects } }));
        // S3 answers 200 even when it failed to delete some.
        if (result.Errors?.length)
          throw new Error(`${result.Errors.length} backup(s) not deleted.`);
      }
    },
  };
}
