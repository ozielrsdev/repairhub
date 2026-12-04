// Mensagem de erro da regra ou do banco, já em português para quem usa o sistema.
function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      className="form-error rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
      role="alert"
    >
      {message}
    </p>
  )
}

export default ErrorMessage
