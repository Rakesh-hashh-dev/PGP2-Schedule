import { describe, expect, it, vi } from "vitest";
import { formatReport, sendReport } from "./feedbackInbox.js";

const draft = { category:"schedule", rating:4, context:"Full Schedule · Week", Subject:"DM", message:"  Check time ", request:"token" };
function database(error) {
  const insert = vi.fn().mockResolvedValue({});
  return { rpc:vi.fn().mockResolvedValue({error}), from:vi.fn().mockReturnValue({insert}), insert };
}

describe("feedback delivery", () => {
  it("sends only the visible category fields and removable context", () => {
    expect(formatReport(draft)).toContain("Subject · DM");
    const report = formatReport({...draft,category:"other",context:null});
    expect(report).toBe("Other · 4/5\nCheck time");
  });
  it("reuses the draft token and sends just the compressed image data", async () => {
    const client = database(null);
    await sendReport(client,"u",{...draft,image:"data:image/jpeg;base64,abc"});
    expect(client.rpc).toHaveBeenCalledWith("submit_feedback",{p_request:"token",p_message:formatReport(draft),p_image:"abc"});
    expect(client.from).not.toHaveBeenCalled();
  });
  it("uses legacy delivery only when the RPC does not exist", async () => {
    const client = database({code:"PGRST202"});
    await sendReport(client,"u",draft);
    expect(client.insert).toHaveBeenCalledWith({user_id:"u",message:formatReport(draft),status:"pending"});
    await expect(sendReport(client,"u",{...draft,image:"data:image/jpeg;base64,abc"})).rejects.toThrow("Screenshot");
    expect(client.insert).toHaveBeenCalledTimes(1);
  });
  it("never retries an ambiguous failure through the legacy path", async () => {
    const client = database({code:"network"});
    await expect(sendReport(client,"u",draft)).rejects.toThrow("retry");
    expect(client.from).not.toHaveBeenCalled();
    await expect(sendReport(client,null,draft)).rejects.toThrow("Sign in");
  });
});
