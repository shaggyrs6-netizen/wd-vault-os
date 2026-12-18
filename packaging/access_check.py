"""Guest-only external AT-SPI check. Never inspect fields or print note text."""
import gi,time
gi.require_version("Atspi","2.0")
from gi.repository import Atspi
Atspi.init()
def nodes(obj,depth=0):
    yield obj
    if depth<18:
        for i in range(min(obj.get_child_count(),80)):
            child=obj.get_child_at_index(i)
            if child:yield from nodes(child,depth+1)
seen=set()
end=time.monotonic()+480
while time.monotonic()<end:
    desk=Atspi.get_desktop(0)
    for a in range(desk.get_child_count()):
        try:
            app=desk.get_child_at_index(a)
            if not app:continue
            for i in range(app.get_child_count()):
                frame=app.get_child_at_index(i)
                if not frame or not frame.get_name().startswith('WD Vault OS · Willow First Steps'):continue
                for item in nodes(frame):
                    name=item.get_name()
                    if name in ('Allow local progress','Write locally','Connect to ChatGPT','Organise with Codex','Chat','My memory','Settings','Display and text size','Done','High contrast','Reduce motion','Disconnect Codex','Create my vault','Send'):
                        result=(name,item.get_role_name(),item.get_state_set().contains(Atspi.StateType.FOCUSED))
                        if result not in seen:
                            print(*result,flush=True)
                            seen.add(result)
        except Exception:continue
    time.sleep(.7)
