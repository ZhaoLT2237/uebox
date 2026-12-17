import { ipcMain } from 'electron'
import { AssetImportService } from '../services/asset/AssetImportService'

/**
 * 重新导入单个资产
 */
ipcMain.handle('asset:reimportAsset', async (_, assetKey: string) => {
  try {
    const service = new AssetImportService()
    const success = await service.reimportAsset(assetKey)
    return { success }
  } catch (error) {
    console.error('[IPC] 重新导入资产失败:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }
})

/**
 * 重新导入文件夹
 */
ipcMain.handle('asset:reimportFolder', async (_, folderKey: string) => {
  try {
    const service = new AssetImportService()
    const result = await service.reimportFolder(folderKey)
    return {
      success: true,
      total: result.total,
      successCount: result.success,
      failed: result.failed
    }
  } catch (error) {
    console.error('[IPC] 重新导入文件夹失败:', error)
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }
})
