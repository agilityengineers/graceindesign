"use client";
import { useRouter } from "next/navigation";
import UploadButton from "./UploadButton";

/** Adds a paid download to a shop product. The file goes to private storage (never the media library) and appears in the list once it has arrived. */
export default function ProductFileUpload({ productId }: { productId: number }) {
  const router = useRouter();
  return <UploadButton label="Upload a file buyers receive" accept="*/*" className="btn btn-navy btn-sm" meta={{ productId }} onUploaded={() => router.refresh()} />;
}
