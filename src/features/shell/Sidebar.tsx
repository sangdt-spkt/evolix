import { newBranch } from '../branches/actions';
import { BranchList } from '../branches/BranchList';
import { FileTree } from '../tree/FileTree';
import { branchStore } from '../../stores/branches';
import { fileStore } from '../../stores/files';
import { resize, ui } from '../../stores/ui';
import { IconButton } from '../../ui/Button';
import { Resizer } from '../../ui/Resizer';
import css from './shell.module.css';

/** Full sidebar: Branches above, Files below (split is resizable). */
export function Sidebar() {
  return (
    <>
      <aside class={`${css.pane} ${css.side}`} style={{ width: `${ui.sidebarW}px` }}>
        <section class={css.sect} style={{ height: `${ui.branchesH}px` }}>
          <div class={css.sectHead}>
            <span class={css.sectTitle}>Branches</span>
            <IconButton icon="plus" label="New branch" onClick={() => newBranch(null)} />
            <IconButton icon="refresh" label="Refresh branches" onClick={branchStore.load} />
          </div>
          <div class={css.sectBody}>
            <BranchList />
          </div>
        </section>
        <Resizer axis="y" label="Resize branches" size={ui.branchesH} onSize={(px) => resize('branchesH', px)} />
        <section class={css.sect} style={{ flex: 1 }}>
          <div class={css.sectHead}>
            <span class={css.sectTitle}>Files</span>
            <IconButton icon="refresh" label="Refresh files" onClick={fileStore.refresh} />
          </div>
          <FileTree />
        </section>
      </aside>
      <Resizer axis="x" label="Resize sidebar" size={ui.sidebarW} onSize={(px) => resize('sidebarW', px)} />
    </>
  );
}
