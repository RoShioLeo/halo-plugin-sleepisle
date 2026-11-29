package cloud.lemonslice.sleepisle;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;
import run.halo.app.core.user.service.RoleService;

@Component
public final class Access {
    public record Identity(String name, boolean authenticated, boolean administrator) {}
    private final RoleService roles;
    public Access(RoleService roles) { this.roles=roles; }
    public Mono<Identity> identity() {
        return ReactiveSecurityContextHolder.getContext().map(context->context.getAuthentication())
            .filter(authentication->authentication!=null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken))
            .flatMap(authentication->roles.getRolesByUsername(authentication.getName()).hasElement("super-role")
                .map(admin->new Identity(authentication.getName(),true,admin)))
            .defaultIfEmpty(new Identity("",false,false));
    }
    public static void require(Identity actor, VisionConfig config) {
        if(!actor.authenticated())throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"请先登录博客，再使用截图识别");
        if(!actor.administrator()&&!config.allowAuthenticated())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"本站截图识别目前仅对管理员开放");
        if(!config.enabled()||!config.configured())
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"视觉 AI 尚未配置，可先手动录入");
    }
}
