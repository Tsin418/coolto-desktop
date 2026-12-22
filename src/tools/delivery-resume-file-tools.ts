import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import type { DeliveryResumeFile, DeliveryResumeFileStore } from
  "../delivery-resume-files/types.js";
import type { SelectedFileRegistry } from
  "../files/selected-file-registry.js";

const noParameters = Type.Object({});
const selectParameters = Type.Object({
  fileId: Type.String({ minLength: 1, maxLength: 100 }),
});

export function createDeliveryResumeFileTools(
  files: DeliveryResumeFileStore,
  selectedFiles?: SelectedFileRegistry,
): AgentTool[] {
  const tools: AgentTool[] = [
    {
      name: "list_delivery_resume_files",
      label: "查看用户原始简历",
      description:
        "列出用户原样保存在本机、只用于投递的 PDF/DOCX。它们不属于简历写作资产，" +
        "可由用户指定用于任意岗位，不做相关性判断。",
      parameters: noParameters,
      execute: async () => {
        const items = await files.list();
        return {
          content: [{ type: "text", text: JSON.stringify({
            items,
            instruction:
              "用户指定其中一份时调用 select_delivery_resume_file，然后停止所有简历生成、修改、复用和质量判断。",
          }) }],
          details: items,
        };
      },
    },
    {
      name: "select_delivery_resume_file",
      label: "选择用户原始简历投递",
      description:
        "将用户明确指定的原始文件设为当前首选投递文件。任何岗位均可选择；" +
        "本工具不会生成、修改、解析或关联其它简历。",
      parameters: selectParameters,
      executionMode: "sequential",
      execute: async (_id, input) => {
        const file = await files.setPreferred(
          (input as { fileId: string }).fileId,
        );
        return {
          content: [{ type: "text", text:
            `已选择${slotLabel(file)}《${file.title}》用于投递。` +
            "该文件可用于任意岗位，内容保持原样。" }],
          details: file,
        };
      },
    },
  ];
  if (selectedFiles) tools.push(saveSelectedFileTool(files, selectedFiles));
  return tools;
}

function saveSelectedFileTool(
  files: DeliveryResumeFileStore,
  selectedFiles: SelectedFileRegistry,
): AgentTool<typeof selectParameters> {
  return {
    name: "save_selected_file_as_delivery_resume",
    label: "原样保存用户简历",
    description:
      "把本轮用户明确上传的 PDF/DOCX 原始字节保存到独立投递文件仓库。" +
      "只用于用户明确说作为原始简历、投递文件或不要修改时；禁止先解析，也不进入简历写作。",
    parameters: selectParameters,
    executionMode: "sequential",
    execute: async (_id, input) => {
      const selected = await selectedFiles.read(input.fileId);
      const saved = await files.importContent(
        selected.metadata.filename,
        selected.content,
      );
      const preferred = await files.setPreferred(saved.id);
      return {
        content: [{
          type: "text",
          text: `已将《${preferred.title}》原样保存为${slotLabel(preferred)}，` +
            "可在「求职仓库 → 简历资产 → 原始简历」中查看；" +
            "可用于任意岗位，未解析或修改文件内容。",
        }],
        details: preferred,
      };
    },
  };
}

function slotLabel(file: DeliveryResumeFile): string {
  return file.slot ? `原始简历 ${file.slot}` : "历史原始简历";
}
