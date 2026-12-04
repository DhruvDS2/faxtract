import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useUpload } from "@/api/queries";
import { describeError } from "@/components/States";
import { Button, type ButtonProps } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";

/** Where to follow a new upload: the pipeline graph (the button) or the referral itself (a drop). */
export type FollowTo = "graph" | "referral";

/**
 * The one upload path, shared by the button and the queue's drop target: the same
 * mutation, the same toasts, then straight to the new referral. The run continues in
 * the background. The button follows it on the pipeline graph (the demo script depends
 * on this: /graph?referral=<id>); a drop opens the referral so the fields fill in on screen.
 */
export function useFaxUpload() {
  const upload = useUpload();
  const navigate = useNavigate();

  const send = (file: File, follow: FollowTo) => {
    if (upload.isPending) return;
    upload.mutate(
      { file },
      {
        onSuccess: (rec) => {
          toast.success(`Uploaded ${rec.source_name}`, {
            description: follow === "graph" ? "The pipeline is reading it. Following it on the graph." : "The pipeline is reading it now.",
          });
          navigate(follow === "graph" ? `/graph?referral=${rec.id}` : `/referrals/${rec.id}`);
        },
        onError: (err) => toast.error("Couldn't upload the fax", { description: describeError(err).cause }),
      },
    );
  };

  return { send, pending: upload.isPending, file: upload.isPending ? upload.variables?.file : undefined };
}

/** Upload a fax PDF and follow it on the pipeline graph. */
export function UploadButton({ variant = "primary", size = "md" }: Pick<ButtonProps, "variant" | "size">) {
  const input = useRef<HTMLInputElement>(null);
  const { send, pending } = useFaxUpload();

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        data-testid="upload-input"
        aria-label="Upload fax PDF"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) send(file, "graph");
          e.target.value = ""; // allow picking the same file again
        }}
      />
      <Button variant={variant} size={size} onClick={() => input.current?.click()} loading={pending} loadingText="Uploading…">
        Upload fax
      </Button>
    </>
  );
}
