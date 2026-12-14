# Installed as init_unreal.py only in a disposable copy.
import os
import unreal


def watch_exit(delta):
    if os.path.isfile(os.path.join(unreal.Paths.project_saved_dir(), "bench.stop")):
        unreal.unregister_slate_post_tick_callback(handle)
        unreal.SystemLibrary.quit_editor()


handle = unreal.register_slate_post_tick_callback(watch_exit)
