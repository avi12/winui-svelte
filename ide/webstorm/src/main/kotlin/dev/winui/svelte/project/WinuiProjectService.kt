package dev.winui.svelte.project

import com.intellij.lang.injection.InjectedLanguageManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.roots.ProjectRootManager
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.psi.PsiElement
import com.intellij.psi.PsiFile
import com.intellij.psi.PsiManager
import com.intellij.psi.util.CachedValueProvider
import com.intellij.psi.util.CachedValuesManager

@Service(Service.Level.PROJECT)
internal class WinuiProjectService(
  private val project: Project
) {
  fun isWinuiFile(file: PsiFile): Boolean = isWinuiLocation(file.virtualFile ?: file.originalFile.virtualFile)

  fun isWinuiElement(element: PsiElement): Boolean {
    val file = element.containingFile ?: return false
    return isWinuiFile(InjectedLanguageManager.getInstance(project).getTopLevelFile(file))
  }

  fun isWinuiLocation(location: VirtualFile?): Boolean {
    val isDirectory = location?.isDirectory == true
    val start =
      if (isDirectory) {
        location
      } else {
        location?.parent
      }
    val nearest =
      generateSequence(start) { it.parent }
        .mapNotNull { it.findChild(SvelteSyntax.MANIFEST_NAME) }
        .firstOrNull()
    val roots =
      ProjectRootManager
        .getInstance(
          project
        ).contentRoots
        .mapNotNull { it.findChild(SvelteSyntax.MANIFEST_NAME) }
    return (listOfNotNull(nearest) + roots).distinct().any { dependsOnLibrary(it) }
  }

  private fun dependsOnLibrary(manifest: VirtualFile): Boolean {
    val psi = PsiManager.getInstance(project).findFile(manifest) ?: return false
    return CachedValuesManager.getCachedValue(psi) {
      CachedValueProvider.Result.create(PackageManifest.dependsOnLibrary(psi.text), psi)
    }
  }

  companion object {
    fun of(project: Project): WinuiProjectService = project.service()
  }
}
