import { UploadExhibitAlternativeInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

/** The open alternative's image arrives as base64 and is decoded to bytes for the media store. */
export const uploadExhibitAlternativeFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(UploadExhibitAlternativeInput)
  .handler(async ({ data, context }) =>
    call(() =>
      getDeps().content.uploadExhibitAlternative({
        actor: context.actor,
        exhibitId: data.exhibitId,
        description: data.description,
        contentType: data.contentType,
        image: Uint8Array.from(Buffer.from(data.imageBase64, "base64")),
      }),
    ),
  );
