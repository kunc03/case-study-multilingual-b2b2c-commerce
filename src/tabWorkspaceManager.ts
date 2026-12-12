import type { WorkspaceTab } from './types.ts'

export interface CloseTabResult {
  closed: boolean
  reason?: 'PINNED' | 'DIRTY_CONFIRMATION_REQUIRED' | 'NOT_FOUND'
  nextActiveTabId: string | null
}

/**
 * Chrome-like multi-tab workspace state controller for admin consoles.
 * Deduplicates tabs by routeKey and blocks accidental closure of unsaved edits.
 */
export class AdminTabManager {
  private tabs: WorkspaceTab[] = []
  private activeTabId: string | null = null

  public listTabs(): readonly WorkspaceTab[] {
    return this.tabs.map((tab) => ({ ...tab }))
  }

  public getActiveTabId(): string | null {
    return this.activeTabId
  }

  public openTab(input: Omit<WorkspaceTab, 'dirty'> & { dirty?: boolean }): WorkspaceTab {
    const existing = this.tabs.find((tab) => tab.routeKey === input.routeKey)
    if (existing) {
      this.activeTabId = existing.id
      return { ...existing }
    }

    const created: WorkspaceTab = {
      id: input.id,
      routeKey: input.routeKey,
      title: input.title,
      pinned: input.pinned,
      dirty: Boolean(input.dirty),
    }

    this.tabs.push(created)
    this.activeTabId = created.id
    return { ...created }
  }

  public activateTab(tabId: string): boolean {
    if (!this.tabs.some((tab) => tab.id === tabId)) {
      return false
    }
    this.activeTabId = tabId
    return true
  }

  public setDirty(tabId: string, dirty: boolean): void {
    const found = this.tabs.find((tab) => tab.id === tabId)
    if (!found) {
      throw new Error(`Tab "${tabId}" not found`)
    }
    found.dirty = dirty
  }

  public closeTab(tabId: string, force = false): CloseTabResult {
    const index = this.tabs.findIndex((tab) => tab.id === tabId)
    if (index === -1) {
      return { closed: false, reason: 'NOT_FOUND', nextActiveTabId: this.activeTabId }
    }

    const target = this.tabs[index]!
    if (target.pinned) {
      return { closed: false, reason: 'PINNED', nextActiveTabId: this.activeTabId }
    }
    if (target.dirty && !force) {
      return {
        closed: false,
        reason: 'DIRTY_CONFIRMATION_REQUIRED',
        nextActiveTabId: this.activeTabId,
      }
    }

    this.tabs.splice(index, 1)

    if (this.activeTabId === tabId) {
      const replacement = this.tabs[index] ?? this.tabs[index - 1] ?? null
      this.activeTabId = replacement?.id ?? null
    }

    return {
      closed: true,
      nextActiveTabId: this.activeTabId,
    }
  }
}
