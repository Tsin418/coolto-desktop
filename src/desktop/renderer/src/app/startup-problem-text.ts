import type { WorkspaceProblem } from "@desktop/types";

/** `slow`: opening the data has not failed, it just does not finish. */
export type StartupProblem = WorkspaceProblem | "slow";

export interface StartupProblemText {
  title: string;
  detail: string;
  /** The data itself is out of reach, so restoring a backup or starting over can help. */
  replaceable: boolean;
}

const TEXT: Record<StartupProblem, StartupProblemText> = {
  key: {
    title: "这台电脑解不开已保存的数据",
    detail: "数据用另一个系统账户或另一台电脑的密钥加密，或者密钥文件丢失了。如果你移动过数据文件夹，请放回原来的电脑和账户里打开。",
    replaceable: true,
  },
  database: {
    title: "本机数据库已损坏", detail: "Coolto 读不出保存的经历、岗位、简历和投递。文件还在，没有被改动。", replaceable: true,
  },
  identity: {
    title: "无法确认已保存的数据属于谁",
    detail: "数据文件夹里的身份文件已损坏。数据没有被改动；如果你有备份，把 local-desktop 文件夹里的 identity.json 放回去就能打开。",
    replaceable: true,
  },
  secure_storage: {
    title: "系统的安全存储现在不可用",
    detail: "Coolto 用它保管加密数据的密钥。数据没有问题，请解锁系统钥匙串或重新登录电脑，然后再试一次。",
    replaceable: false,
  },
  busy: {
    title: "本机数据正被其他程序使用",
    detail: "请关闭可能占用它的程序，例如备份、同步或杀毒软件，然后再试一次。", replaceable: false,
  },
  disk_full: {
    title: "磁盘空间不足", detail: "Coolto 无法打开本机数据。请腾出一些空间，然后再试一次。", replaceable: false,
  },
  no_access: {
    title: "没有权限读写数据文件夹", detail: "请检查数据文件夹的权限，或关闭正在使用它的程序，然后再试一次。", replaceable: false,
  },
  unknown: {
    title: "本机数据没有打开", detail: "原因没能确定，数据没有被改动。请先再试一次，或重新启动 Coolto。", replaceable: true,
  },
  slow: {
    title: "打开本机数据用的时间比平时长",
    detail: "可以继续等待，打开后会自动进入。如果一直没有反应，请退出 Coolto 后重新打开。", replaceable: false,
  },
};

export function startupProblemText(problem: StartupProblem): StartupProblemText {
  return TEXT[problem];
}
