const btnTema = document.getElementById('toggle-tema');

function atualizarInterfaceTema(eEscuro) {
  if (eEscuro) {
    document.body.classList.add('dark-mode');
  } else {
    document.body.classList.remove('dark-mode');
  }
  btnTema.setAttribute('aria-label', eEscuro ? 'Ativar tema claro' : 'Ativar tema escuro');
}

const temaSalvo = localStorage.getItem('temaPref');
atualizarInterfaceTema(temaSalvo === 'escuro');

btnTema.addEventListener('click', () => {
  const eModoEscuroAtual = document.body.classList.toggle('dark-mode');
  atualizarInterfaceTema(eModoEscuroAtual);
  localStorage.setItem('temaPref', eModoEscuroAtual ? 'escuro' : 'claro');
});
