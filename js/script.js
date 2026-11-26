const temaSalvo = localStorage.getItem('temaPref');
document.documentElement.classList.toggle('dark-mode', temaSalvo === 'escuro');

document.addEventListener('DOMContentLoaded', () => {
  document.querySelector('.menu-nav a.ativo')?.scrollIntoView({
    block: 'nearest',
    inline: 'start'
  });

  const btnTema = document.getElementById('toggle-tema');
  btnTema.setAttribute('aria-label', temaSalvo === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro');

  btnTema.addEventListener('click', () => {
    const eModoEscuroAtual = document.documentElement.classList.toggle('dark-mode');
    btnTema.setAttribute('aria-label', eModoEscuroAtual ? 'Ativar tema claro' : 'Ativar tema escuro');
    localStorage.setItem('temaPref', eModoEscuroAtual ? 'escuro' : 'claro');
    window.dispatchEvent(new Event('smmee:themechange'));
  });
});
